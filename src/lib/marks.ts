import anthropic from "../icons/marks/anthropic.svg?raw";
import deepseek from "../icons/marks/deepseek.svg?raw";
import gemini from "../icons/marks/gemini.svg?raw";
import grok from "../icons/marks/grok.svg?raw";
import meta from "../icons/marks/meta.svg?raw";
import mistral from "../icons/marks/mistral.svg?raw";
import openai from "../icons/marks/openai.svg?raw";
import openrouter from "../icons/marks/openrouter.svg?raw";
import xai from "../icons/marks/xai.svg?raw";
import type { IconId } from "./model-icon";

export const MARKS: Record<IconId, { svg: string; tone: "mono" | "color" }> = {
  openai: { svg: openai, tone: "mono" },
  anthropic: { svg: anthropic, tone: "mono" },
  gemini: { svg: gemini, tone: "color" },
  openrouter: { svg: openrouter, tone: "color" },
  meta: { svg: meta, tone: "mono" },
  mistral: { svg: mistral, tone: "color" },
  deepseek: { svg: deepseek, tone: "color" },
  xai: { svg: xai, tone: "mono" },
  grok: { svg: grok, tone: "mono" },
};
