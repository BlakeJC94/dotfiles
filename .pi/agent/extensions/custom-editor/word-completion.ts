export function collectHistoryWords(prompts: readonly string[]): string[] {
  const words: string[] = [];
  const seen = new Set<string>();

  for (const prompt of prompts) {
    for (const match of prompt.matchAll(/[\p{L}\p{N}_]+/gu)) {
      const word = match[0];
      const normalized = word.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      words.push(word);
    }
  }

  return words;
}

export function shouldHandleWordCompletion(isTab: boolean, autocompleteOpen: boolean): boolean {
  return isTab && !autocompleteOpen;
}

export function findWordCompletions(prefix: string, words: readonly string[]): string[] {
  const normalizedPrefix = prefix.toLowerCase();
  return words.filter(
    (word) => word.length > prefix.length && word.toLowerCase().startsWith(normalizedPrefix),
  );
}

export interface WordCompletionCyclePosition {
  index: number;
  text: string;
  line: number;
  cursorCol: number;
}

export function nextWordCompletionIndex(
  cycle: WordCompletionCyclePosition,
  text: string,
  line: number,
  cursorCol: number,
  count: number,
): number | undefined {
  if (cycle.text !== text || cycle.line !== line || cycle.cursorCol !== cursorCol) return undefined;
  return (cycle.index + 1) % count;
}
