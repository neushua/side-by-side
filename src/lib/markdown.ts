export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; text: string }
  | { type: "em"; text: string }
  | { type: "link"; text: string; href: string };

export type Block =
  | { type: "p"; inlines: Inline[] }
  | { type: "h"; level: 1 | 2 | 3; inlines: Inline[] }
  | { type: "ul"; items: Inline[][] }
  | { type: "ol"; items: Inline[][] }
  | { type: "quote"; inlines: Inline[] }
  | { type: "code"; lang: string; text: string };

const INLINE =
  /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const text = source.replace(/\r\n/g, "\n");
  const fence = /```([^\n`]*)\n([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text))) {
    pushFlow(blocks, text.slice(last, match.index));
    blocks.push({
      type: "code",
      lang: match[1].trim().slice(0, 24),
      text: match[2].replace(/\n$/, ""),
    });
    last = match.index + match[0].length;
  }
  const rest = text.slice(last);
  const open = /```([^\n`]*)\n([\s\S]*)$/.exec(rest);
  if (open && open.index != null) {
    pushFlow(blocks, rest.slice(0, open.index));
    blocks.push({ type: "code", lang: open[1].trim().slice(0, 24), text: open[2] });
  } else {
    pushFlow(blocks, rest);
  }
  return blocks;
}

export function parseInlines(input: string): Inline[] {
  const out: Inline[] = [];
  const re = new RegExp(INLINE.source, "g");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input))) {
    if (match.index > last) out.push({ type: "text", text: input.slice(last, match.index) });
    if (match[1] != null) out.push({ type: "code", text: match[1] });
    else if (match[2] != null) out.push({ type: "strong", text: match[2] });
    else if (match[3] != null) out.push({ type: "em", text: match[3] });
    else if (match[4] != null && match[5] != null) out.push({ type: "link", text: match[4], href: match[5] });
    last = match.index + match[0].length;
  }
  if (last < input.length) out.push({ type: "text", text: input.slice(last) });
  return out.length > 0 ? out : [{ type: "text", text: input }];
}

function pushFlow(blocks: Block[], chunk: string): void {
  const lines = chunk.split("\n");
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushParagraph = () => {
    const text = paragraph.join(" ").trim();
    paragraph = [];
    if (text) blocks.push({ type: "p", inlines: parseInlines(text) });
  };
  const flushList = () => {
    if (!list) return;
    blocks.push({
      type: list.ordered ? "ol" : "ul",
      items: list.items.map((item) => parseInlines(item)),
    });
    list = null;
  };
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      blocks.push({
        type: "h",
        level: level === 1 || level === 2 || level === 3 ? level : 3,
        inlines: parseInlines(heading[2]),
      });
      continue;
    }
    const quote = /^>\s?(.+)$/.exec(trimmed);
    if (quote) {
      flushParagraph();
      flushList();
      blocks.push({ type: "quote", inlines: parseInlines(quote[1]) });
      continue;
    }
    const bullet = /^[-*]\s+(.+)$/.exec(trimmed);
    const ordered = /^\d+[.)]\s+(.+)$/.exec(trimmed);
    if (bullet || ordered) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      const item = (bullet ?? ordered)?.[1] ?? "";
      if (!list || list.ordered !== isOrdered) {
        flushList();
        list = { ordered: isOrdered, items: [] };
      }
      list.items.push(item);
      continue;
    }
    flushList();
    paragraph.push(trimmed);
  }
  flushParagraph();
  flushList();
}
