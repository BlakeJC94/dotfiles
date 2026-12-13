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

export function completeWord(prefix: string, words: readonly string[]): string | undefined {
  const normalizedPrefix = prefix.toLowerCase();
  return words.find(
    (word) => word.length > prefix.length && word.toLowerCase().startsWith(normalizedPrefix),
  );
}
