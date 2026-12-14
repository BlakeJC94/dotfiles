import type {
  AutocompleteItem,
  AutocompleteSuggestions,
} from "@earendil-works/pi-tui";

export const HISTORY_WORD_DESCRIPTION = "session history";

export function collectHistoryWords(prompts: readonly string[]): string[] {
  const words = new Map<string, {
    word: string;
    promptCount: number;
    newestPrompt: number;
    firstSeen: number;
  }>();
  let firstSeen = 0;

  prompts.forEach((prompt, promptIndex) => {
    const seenInPrompt = new Set<string>();
    for (const match of prompt.matchAll(/[\p{L}\p{N}_]+/gu)) {
      const word = match[0];
      const normalized = word.toLowerCase();
      let stats = words.get(normalized);
      if (!stats) {
        stats = { word, promptCount: 0, newestPrompt: promptIndex, firstSeen: firstSeen++ };
        words.set(normalized, stats);
      }
      if (seenInPrompt.has(normalized)) continue;
      seenInPrompt.add(normalized);
      stats.promptCount++;
    }
  });

  return [...words.values()]
    .sort((a, b) =>
      b.promptCount - a.promptCount ||
      a.newestPrompt - b.newestPrompt ||
      a.firstSeen - b.firstSeen
    )
    .map(({ word }) => word);
}

export function findWordCompletions(prefix: string, words: readonly string[]): string[] {
  const normalizedPrefix = prefix.toLowerCase();
  return words
    .filter(
      (word) => word.length > prefix.length && word.toLowerCase().startsWith(normalizedPrefix),
    )
    .sort((a, b) => Number(b.startsWith(prefix)) - Number(a.startsWith(prefix)));
}

export function getHistoryWordSuggestions(
  lines: string[],
  cursorLine: number,
  cursorCol: number,
  words: readonly string[],
): AutocompleteSuggestions | null {
  const line = lines[cursorLine] ?? "";
  const beforeCursor = line.slice(0, cursorCol);
  const token = beforeCursor.match(/\S+$/u)?.[0] ?? "";
  const trimmed = beforeCursor.trimStart();
  const isSlashCommand = trimmed.startsWith("/") && trimmed.includes(" ");
  if (token.includes("/") || token.startsWith("@") || isSlashCommand) return null;

  const prefix = beforeCursor.match(/[\p{L}\p{N}_]+$/u)?.[0];
  if (!prefix) return null;

  const items: AutocompleteItem[] = findWordCompletions(prefix, words).map((word) => ({
    value: word,
    label: word,
    description: HISTORY_WORD_DESCRIPTION,
  }));
  return items.length > 0 ? { items, prefix } : null;
}

export function mergeHistoryWordSuggestions(
  historySuggestions: AutocompleteSuggestions,
  nativeSuggestions: AutocompleteSuggestions | null,
): AutocompleteSuggestions {
  if (!nativeSuggestions || nativeSuggestions.prefix !== historySuggestions.prefix) {
    return nativeSuggestions ?? historySuggestions;
  }

  const historyValues = new Set(historySuggestions.items.map((item) => item.value));
  return {
    prefix: historySuggestions.prefix,
    items: [
      ...historySuggestions.items,
      ...nativeSuggestions.items.filter((item) => !historyValues.has(item.value)),
    ],
  };
}

export function isHistoryWordCompletion(item: AutocompleteItem): boolean {
  return item.description === HISTORY_WORD_DESCRIPTION;
}

export function applyHistoryWordCompletion(
  lines: string[],
  cursorLine: number,
  cursorCol: number,
  item: AutocompleteItem,
  prefix: string,
): { lines: string[]; cursorLine: number; cursorCol: number } {
  const line = lines[cursorLine] ?? "";
  const wordStart = cursorCol - prefix.length;
  const word = line.slice(wordStart).match(/^[\p{L}\p{N}_]+/u)?.[0] ?? prefix;
  const nextLines = [...lines];
  nextLines[cursorLine] =
    line.slice(0, wordStart) + item.value + line.slice(wordStart + word.length);

  return {
    lines: nextLines,
    cursorLine,
    cursorCol: wordStart + item.value.length,
  };
}
