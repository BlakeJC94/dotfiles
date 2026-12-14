import assert from "node:assert/strict";
import { test } from "node:test";
import { ReviewControls, getLiveReviewOutput, setLiveReviewOutput, subscribeReviewViews } from "../review-view-state.ts";

test("interrupt stops the child and waits for continue before creating another", async () => {
  const controls = new ReviewControls();
  const original = controls.child;
  controls.interrupt();
  assert.equal(original.signal.aborted, true);
  assert.equal(controls.interrupted, true);
  let resumed = false;
  const waiting = controls.waitForContinuation().then(() => { resumed = true; });
  await Promise.resolve();
  assert.equal(resumed, false);
  controls.continue();
  await waiting;
  assert.equal(controls.interrupted, false);
  assert.notEqual(controls.child, original);
  assert.equal(controls.child.signal.aborted, false);
});

test("continue arriving before child shutdown is not lost", async () => {
  const controls = new ReviewControls();
  controls.interrupt();
  controls.continue();
  await controls.waitForContinuation();
  assert.equal(controls.child.signal.aborted, false);
});

test("exit releases an interrupted run without starting another child", async () => {
  const controls = new ReviewControls();
  const child = controls.child;
  controls.interrupt();
  const waiting = controls.waitForContinuation();
  controls.exit();
  await waiting;
  controls.continue();
  assert.equal(controls.exited, true);
  assert.equal(controls.child, child);
  assert.equal(child.signal.aborted, true);
});

test("closing a viewer subscription preserves the running child and output", () => {
  const controls = new ReviewControls();
  let renders = 0;
  const close = subscribeReviewViews(() => { renders++; });
  setLiveReviewOutput("close-test", "partial output");
  close();
  setLiveReviewOutput("close-test", "complete output");
  assert.equal(renders, 1);
  assert.equal(controls.child.signal.aborted, false);
  assert.equal(getLiveReviewOutput("close-test"), "complete output");
});
