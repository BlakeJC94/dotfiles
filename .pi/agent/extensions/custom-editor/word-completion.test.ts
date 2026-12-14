import assert from "node:assert/strict";
import test from "node:test";
import {
  applyHistoryWordCompletion,
  collectHistoryWords,
  findWordCompletions,
  getHistoryWordSuggestions,
  isHistoryWordCompletion,
  mergeHistoryWordSuggestions,
} from "./word-completion.ts";

test("ranks words by prompt frequency, then recency, preserving first spelling", () => {
  assert.deepEqual(
    collectHistoryWords(["Build Canvas", "canvas builder", "New feature"]),
    ["Canvas", "Build", "builder", "New", "feature"],
  );
});

test("counts each word once per prompt before ranking", () => {
  assert.deepEqual(
    collectHistoryWords(["compile compile", "command", "command", "compiler"]),
    ["command", "compile", "compiler"],
  );
});

test("finds case-insensitive prefix matches without changing candidate spelling", () => {
  assert.deepEqual(findWordCompletions("caN", ["Canvas", "candy", "can", "Build"]), [
    "Canvas",
    "candy",
  ]);
});

test("returns frequency-ranked history suggestions for the current word", () => {
  const words = collectHistoryWords([
    "compile command",
    "compile compiler",
    "command compiler",
    "compiler",
  ]);
  const suggestions = getHistoryWordSuggestions(["say coM now"], 0, 7, words);

  assert.deepEqual(suggestions?.prefix, "coM");
  assert.deepEqual(suggestions?.items.map((item) => item.value), [
    "compiler",
    "compile",
    "command",
  ]);
  assert.ok(suggestions?.items.every(isHistoryWordCompletion));
});

test("ranks exact-case prefix matches ahead of other case-insensitive matches", () => {
  assert.deepEqual(findWordCompletions("Co", ["code", "Copy", "Core", "command"]), [
    "Copy",
    "Core",
    "code",
    "command",
  ]);
});

test("keeps native path items alongside matching history suggestions", () => {
  const history = getHistoryWordSuggestions(["co"], 0, 2, ["command", "compile"]);
  assert.ok(history);

  const native = {
    prefix: "co",
    items: [
      { value: "command", label: "command" },
      { value: "config/", label: "config/" },
    ],
  };
  const merged = mergeHistoryWordSuggestions(history, native);

  assert.deepEqual(
    merged.items.map((item) => item.value),
    ["command", "compile", "config/"],
  );
  assert.deepEqual(
    mergeHistoryWordSuggestions(history, {
      prefix: "./co",
      items: [{ value: "./config/", label: "./config/" }],
    }),
    {
      prefix: "./co",
      items: [{ value: "./config/", label: "./config/" }],
    },
  );
});

test("applies the selected history word over the full current word", () => {
  const suggestions = getHistoryWordSuggestions(
    ["say coMximated now"],
    0,
    7,
    ["compile", "command"],
  );
  assert.ok(suggestions);

  assert.deepEqual(
    applyHistoryWordCompletion(
      ["say coMximated now", "next line"],
      0,
      7,
      suggestions.items[1],
      suggestions.prefix,
    ),
    {
      lines: ["say command now", "next line"],
      cursorLine: 0,
      cursorCol: 11,
    },
  );
});

test("does not replace path, attachment, slash-command, or unmatched input completion", () => {
  const words = ["compile", "command"];

  assert.equal(getHistoryWordSuggestions(["src/co"], 0, 6, words), null);
  assert.equal(getHistoryWordSuggestions(["@co"], 0, 3, words), null);
  assert.equal(getHistoryWordSuggestions(["/model co"], 0, 9, words), null);
  assert.equal(getHistoryWordSuggestions(["unmatched"], 0, 9, words), null);
});
