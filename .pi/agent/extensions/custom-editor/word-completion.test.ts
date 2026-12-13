import assert from "node:assert/strict";
import test from "node:test";
import { collectHistoryWords, completeWord } from "./word-completion.ts";

test("history words keep first-seen spelling and newest-first order", () => {
  assert.deepEqual(
    collectHistoryWords(["Canva tools", "canva coding tools"]),
    ["Canva", "tools", "coding"],
  );
});

test("completion matches prefixes without case and preserves candidate spelling", () => {
  assert.equal(completeWord("coM", ["compile", "command"]), "compile");
});

test("completion returns no candidate for an exact word or missing prefix", () => {
  assert.equal(completeWord("compile", ["compile"]), undefined);
  assert.equal(completeWord("xyz", ["compile"]), undefined);
});
