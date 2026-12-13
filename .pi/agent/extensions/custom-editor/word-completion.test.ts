import assert from "node:assert/strict";
import test from "node:test";
import {
  collectHistoryWords,
  findWordCompletions,
  nextWordCompletionIndex,
  shouldHandleWordCompletion,
} from "./word-completion.ts";

test("history words keep first-seen spelling and newest-first order", () => {
  assert.deepEqual(
    collectHistoryWords(["Canva tools", "canva coding tools"]),
    ["Canva", "tools", "coding"],
  );
});

test("completion returns case-insensitive prefix matches in history order", () => {
  assert.deepEqual(
    findWordCompletions("coM", ["compile", "command", "commit"]),
    ["compile", "command", "commit"],
  );
});

test("repeated Tab cycles, wraps, and resets after input or cursor movement", () => {
  const first = { index: 0, text: "compile", line: 0, cursorCol: 7 };
  const secondIndex = nextWordCompletionIndex(first, "compile", 0, 7, 3);
  assert.equal(secondIndex, 1);

  const second = { ...first, index: secondIndex!, text: "command" };
  const thirdIndex = nextWordCompletionIndex(second, "command", 0, 7, 3);
  assert.equal(thirdIndex, 2);

  const third = { ...second, index: thirdIndex!, text: "commit", cursorCol: 6 };
  assert.equal(nextWordCompletionIndex(third, "commit", 0, 6, 3), 0);
  assert.equal(nextWordCompletionIndex(third, "commit", 0, 5, 3), undefined);
  assert.equal(nextWordCompletionIndex(third, "committed", 0, 9, 3), undefined);
});

test("an open native autocomplete menu keeps Tab handling", () => {
  assert.equal(shouldHandleWordCompletion(true, true), false);
  assert.equal(shouldHandleWordCompletion(true, false), true);
  assert.equal(shouldHandleWordCompletion(false, false), false);
});

test("completion returns no candidates for an exact word or missing prefix", () => {
  assert.deepEqual(findWordCompletions("compile", ["compile"]), []);
  assert.deepEqual(findWordCompletions("xyz", ["compile"]), []);
});
