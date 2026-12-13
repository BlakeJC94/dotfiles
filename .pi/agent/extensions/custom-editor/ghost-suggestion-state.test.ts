import assert from "node:assert/strict";
import test from "node:test";
import { GhostSuggestionState } from "./ghost-suggestion-state.ts";

test("a hidden suggestion returns when the draft is cleared", () => {
  const state = new GhostSuggestionState();
  state.set("Run the tests");

  assert.equal(state.visible(""), "Run the tests");
  assert.equal(state.visible("I'll type my own prompt"), null);
  assert.equal(state.visible(""), "Run the tests");
});

test("dismissing a suggestion does not restore it when the draft is empty", () => {
  const state = new GhostSuggestionState();
  state.set("Commit the change");
  state.dismiss();

  assert.equal(state.visible(""), null);
});
