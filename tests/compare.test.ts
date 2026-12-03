import { describe, expect, it } from "vitest";
import { uniqueSentences } from "../src/lib/diff";
import { parseMarkdown } from "../src/lib/markdown";
import { normalizeSettings } from "../src/lib/settings";

const SHARED = "Then check factual claims against the selected page text.";

describe("comparison helpers", () => {
  it("marks sentences that only one answer says", () => {
    const texts = [
      `Start with the question the tester actually asked, and mark any answer that drifts. ${SHARED}`,
      `Prefer the answer a tester could follow without guessing. ${SHARED}`,
      `${SHARED} Flag anything that was not on the page.`,
    ];
    const unique = uniqueSentences(texts);
    expect(unique[0]?.some((sentence) => sentence.startsWith("Start with"))).toBe(true);
    expect(unique[1]?.some((sentence) => sentence.startsWith("Prefer the answer"))).toBe(true);
    expect(unique.flat().some((sentence) => sentence === SHARED)).toBe(false);
  });

  it("parses markdown without treating html as markup", () => {
    const blocks = parseMarkdown("Use `code` and **bold**.\n\n```ts\nconst n = 1;\n```\n\n<script>alert(1)</script>");
    expect(blocks.some((block) => block.type === "code" && block.text.includes("const n"))).toBe(true);
    const paragraph = blocks.find((block) => block.type === "p" && block.inlines.some((inline) => inline.type === "code"));
    expect(paragraph?.type).toBe("p");
    const dumped = JSON.stringify(blocks);
    expect(dumped).toContain("<script>alert(1)</script>");
    expect(dumped).not.toContain('"href":"javascript:');
  });

  it("keeps a saved answer layout", () => {
    expect(normalizeSettings({ layout: "tabs", theme: "dark" }).layout).toBe("tabs");
    expect(normalizeSettings({ layout: "nope" }).layout).toBe("stack");
  });
});
