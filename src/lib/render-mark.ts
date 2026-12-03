import { MARKS } from "./marks";
import { iconIdForModel, initialForModel } from "./model-icon";

let sequence = 0;

export function renderMark(modelId: string, label: string | undefined, size: "sm" | "md" | "lg"): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = `mark mark-${size}`;
  wrap.setAttribute("aria-hidden", "true");
  const id = iconIdForModel(modelId);
  if (!id) {
    const initial = initialForModel(modelId, label);
    wrap.classList.add("mark-initial");
    wrap.style.background = initial.color;
    wrap.textContent = initial.letter;
    return wrap;
  }
  wrap.dataset.tone = MARKS[id].tone;
  const parsed = new DOMParser().parseFromString(uniquify(MARKS[id].svg), "image/svg+xml");
  const svg = parsed.documentElement;
  if (svg && svg.tagName.toLowerCase() === "svg") wrap.append(document.importNode(svg, true));
  return wrap;
}

function uniquify(svg: string): string {
  const id = ++sequence;
  return svg
    .replace(/\bid="([^"]+)"/g, (_, name: string) => `id="${name}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, name: string) => `url(#${name}-${id})`);
}
