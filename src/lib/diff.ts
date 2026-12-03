export function sentencesOf(text: string): string[] {
  const plain = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`]+`/g, " ");
  return plain
    .split(/\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/^[-*\d.)\s]+/, "").trim())
    .filter((sentence) => sentence.length >= 40);
}

export function uniqueSentences(texts: string[]): string[][] {
  const groups = texts.map(sentencesOf);
  return groups.map((mine, index) =>
    mine.filter(
      (sentence) => !groups.some((other, otherIndex) => otherIndex !== index && other.some((candidate) => similar(sentence, candidate))),
    ),
  );
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function words(value: string): Set<string> {
  return new Set(value.split(" ").filter((word) => word.length > 3));
}

function similar(a: string, b: string): boolean {
  const left = normalize(a);
  const right = normalize(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const leftWords = words(left);
  const rightWords = words(right);
  if (leftWords.size === 0 || rightWords.size === 0) return false;
  let shared = 0;
  for (const word of leftWords) if (rightWords.has(word)) shared += 1;
  return shared / (leftWords.size + rightWords.size - shared) >= 0.6;
}
