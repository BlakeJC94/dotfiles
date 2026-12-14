import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { Type } from "typebox";
import { getAgentDir } from "@earendil-works/pi-coding-agent";
import type { ExtensionAPI, ExtensionToolContext } from "@earendil-works/pi-coding-agent";

import { parseRoleSettings, readOptionalTextFile } from "./roles.ts";
import { buildReviewPrompt, getReviewState, hasCompletedMarker, type ReviewModelSettings, type ReviewState } from "./review-state.ts";
import { runSubagent } from "./subagent-process.ts";
import { ReviewControls, refreshReviewViews, setReviewControls, setLiveReviewOutput } from "./review-view-state.ts";

let activeReview: AbortController | undefined;

const REVIEW_PARAMS = Type.Object({
  action: Type.Union([Type.Literal("start"), Type.Literal("follow_up"), Type.Literal("resume")]),
  goal: Type.Optional(Type.String()),
  planSection: Type.Optional(Type.String()),
  diffScope: Type.Optional(Type.String()),
  decisions: Type.Optional(Type.String()),
  constraints: Type.Optional(Type.String()),
  checkResults: Type.Optional(Type.String()),
  revision: Type.Optional(Type.String()),
  updates: Type.Optional(Type.String()),
});

interface ReviewParams {
  action: "start" | "follow_up" | "resume";
  goal?: string;
  planSection?: string;
  diffScope?: string;
  decisions?: string;
  constraints?: string;
  checkResults?: string;
  revision?: string;
  updates?: string;
}

export function registerReviewTool(pi: ExtensionAPI): void {
  pi.on("session_shutdown", () => activeReview?.abort());
  pi.registerTool({
    name: "my_agent_review",
    label: "Reviewer Subagent",
    description:
      "Start or resume an isolated read-only reviewer subagent, or continue the same reviewer session for another round.",
    promptSnippet: "request or resume an isolated reviewer subagent",
    promptGuidelines: [
      "Use my_agent_review at review boundaries with the goal, approved plan section (field-note path plus exact `##` heading), exact diff scope, decisions, constraints, and check results.",
      "Use action=start for a new cycle, follow_up after fixes, and resume after an interrupted or blocked request. Never repeat a pending prompt.",
      "Stop after round 3 and report any fixes made after that review as unconfirmed.",
    ],
    parameters: REVIEW_PARAMS,
    defaultActive: false,
    async execute(_toolCallId, params, signal, _onUpdate, ctx: ExtensionToolContext) {
      if (activeReview) return errorResult("A reviewer subagent is already running.");
      if (signal?.aborted) return errorResult("Review was cancelled before starting.");
      const input = params as ReviewParams;
      const branch = ctx.sessionManager.getBranch();
      const current = getReviewState(branch);

      if (input.action === "start") {
        if (current && !current.paneId && !current.exited && current.status !== "completed") {
          return errorResult("A review cycle is already pending. Use action=resume; do not start another reviewer.", current);
        }
        const required = [
          ["goal", input.goal],
          ["planSection", input.planSection],
          ["diffScope", input.diffScope],
          ["decisions", input.decisions],
          ["constraints", input.constraints],
          ["checkResults", input.checkResults],
          ["revision", input.revision],
        ] as const;
        const missing = required.find(([, value]) => !value?.trim());
        if (missing) return errorResult(`action=start requires ${missing[0]}.`);

        const reviewerModel = await getReviewerModel(pi, ctx);
        if (!reviewerModel.ok) return errorResult(reviewerModel.error);
        const id = randomUUID();
        const state: ReviewState = {
          id,
          reviewerModel: reviewerModel.value,
          name: `my-reviewer-${id.slice(0, 8)}`,
          cwd: ctx.cwd,
          round: 1,
          status: "starting",
          goal: input.goal!,
          planSection: input.planSection!,
          diffScope: input.diffScope!,
          decisions: input.decisions!,
          constraints: input.constraints!,
          checkResults: input.checkResults!,
          revision: input.revision!,
          marker: completionMarker(id, 1),
        };
        persist(pi, state);
        return await startReview(pi, state, ctx, signal);
      }

      if (!current) return errorResult("No review cycle exists on this session branch.");
      if (current.exited) return errorResult("This subagent was exited. Use action=start for a new review.", current);
      if (current.paneId) return errorResult("Legacy Herdr review: use action=start for a new subagent cycle.", current);
      if (input.action === "resume") return await resumeReview(pi, current, ctx, signal);
      if (current.status !== "completed") {
        return errorResult("The current round is not complete. Use action=resume; do not send another prompt.", current);
      }
      if (current.round >= 3) return errorResult("This review cycle has reached its three-round limit.", current);
      if (!input.updates?.trim() || !input.checkResults?.trim() || !input.revision?.trim()) {
        return errorResult("action=follow_up requires updates, checkResults, and revision.", current);
      }

      const next: ReviewState = {
        ...current,
        round: current.round + 1,
        status: "waiting",
        updates: input.updates,
        checkResults: input.checkResults,
        revision: input.revision,
        marker: completionMarker(current.id, current.round + 1),
        feedback: undefined,
      };
      persist(pi, next);
      return await sendReviewPrompt(pi, next, ctx, false, signal);
    },
  });
}

async function getReviewerModel(
  pi: ExtensionAPI,
  ctx: ExtensionToolContext,
): Promise<{ ok: true; value: ReviewModelSettings } | { ok: false; error: string }> {
  const path = join(getAgentDir(), "my-agent.json");
  const configText = readOptionalTextFile(path);
  if (!configText.ok) return configText;

  // Without a config file, review with the active model instead of failing.
  if (configText.value === undefined) {
    const model = ctx.model;
    if (!model) return { ok: false, error: "No reviewer configuration file and no active model to review with." };
    return {
      ok: true,
      value: { provider: model.provider, model: model.id, thinkingLevel: ctx.thinkingLevel ?? pi.getThinkingLevel() },
    };
  }

  const parsed = parseRoleSettings(configText.value, "my-reviewer");
  if (!parsed.ok) return parsed;
  const model = ctx.modelRegistry.find(parsed.value.provider, parsed.value.model);
  if (!model) return { ok: false, error: `Reviewer model ${parsed.value.provider}/${parsed.value.model} is unavailable.` };
  if (!ctx.modelRegistry.hasConfiguredAuth(model)) {
    return { ok: false, error: `No configured authentication for reviewer provider ${parsed.value.provider}.` };
  }
  const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model);
  if (!auth.ok) return { ok: false, error: `Reviewer authentication failed: ${auth.error}` };
  return { ok: true, value: parsed.value };
}

async function startReview(pi: ExtensionAPI, state: ReviewState, ctx: ExtensionToolContext, signal?: AbortSignal) {
  state.status = "prompting";
  persist(pi, state);
  return await sendReviewPrompt(pi, state, ctx, false, signal);
}

async function sendReviewPrompt(pi: ExtensionAPI, state: ReviewState, ctx: ExtensionToolContext, resuming = false, signal?: AbortSignal) {
  const parentSignal = signal ?? ctx.signal;
  const controller = new AbortController();
  activeReview = controller;
  const cancel = () => controller.abort();
  parentSignal?.addEventListener("abort", cancel, { once: true });
  if (parentSignal?.aborted) cancel();
  state.status = "waiting";
  persist(pi, state);
  const skillPath = join(homedir(), ".agents", "skills", "my-reviewer", "SKILL.md");
  const controls = new ReviewControls();
  setReviewControls(state.id, controls);
  const exit = () => controls.exit();
  controller.signal.addEventListener("abort", exit, { once: true });
  let continuing = resuming;
  try {
    let feedback: string;
    while (true) {
      controller.signal.throwIfAborted();
      if (controls.exited) throw new Error("Reviewer subagent exited.");
      try {
        feedback = await runSubagent({
      sessionId: state.id,
      cwd: state.cwd ?? ctx.cwd,
      provider: state.reviewerModel.provider,
      model: state.reviewerModel.model,
      thinkingLevel: state.reviewerModel.thinkingLevel,
      skillPath,
      prompt: continuing
        ? `Continue the interrupted review in this session. Do not repeat completed work. End with: ${state.marker}`
        : buildReviewPrompt(state),
      signal: AbortSignal.any([controller.signal, controls.child.signal]),
      onOutput: (output) => {
        setLiveReviewOutput(state.id, output);
      },
        });
        if (controls.exited) throw new Error("Reviewer subagent exited.");
        break;
      } catch (error) {
        if (!controls.child.signal.aborted || controls.exited || controller.signal.aborted) throw error;
        state.status = "blocked";
        persist(pi, state);
        await controls.waitForContinuation();
        continuing = true;
        state.status = "waiting";
        persist(pi, state);
      }
    }
    if (!hasCompletedMarker(feedback, state.marker ?? "")) {
      return block(pi, state, `Reviewer did not produce its completion marker; output is unconfirmed.\n${feedback}`);
    }
    state.status = "completed";
    state.feedback = feedback;
    setLiveReviewOutput(state.id, feedback);
    persist(pi, state);
    return successResult(state, feedback);
  } catch (error) {
    state.status = "blocked";
    if (controls.exited && !controller.signal.aborted) state.exited = true;
    persist(pi, state);
    return errorResult(`Reviewer subagent failed: ${errorMessage(error)}`, state);
  } finally {
    parentSignal?.removeEventListener("abort", cancel);
    controller.signal.removeEventListener("abort", exit);
    setReviewControls(state.id, undefined);
    activeReview = undefined;
  }
}

async function resumeReview(pi: ExtensionAPI, state: ReviewState, ctx: ExtensionToolContext, signal?: AbortSignal) {
  if (state.status === "completed") return successResult(state, state.feedback ?? "Completed feedback is unavailable.");

  if (state.paneId) return errorResult("This review was created by the Herdr-backed version; start a new review cycle to use subagents.", state);
  return await sendReviewPrompt(pi, state, ctx, true, signal);
}

function persist(pi: ExtensionAPI, state: ReviewState): void {
  pi.appendEntry("my-agent-review", state);
  refreshReviewViews();
}

function block(pi: ExtensionAPI, state: ReviewState, message: string) {
  state.status = "blocked";
  persist(pi, state);
  return errorResult(message, state);
}

function successResult(state: ReviewState, feedback: string) {
  return {
    content: [{ type: "text" as const, text: `Review round ${state.round}/3 completed with ${state.name}.\n\n${feedback}` }],
    details: state,
  };
}

function errorResult(message: string, state?: ReviewState) {
  return {
    content: [{ type: "text" as const, text: message }],
    details: state,
    isError: true,
  };
}

function completionMarker(id: string, round: number): string {
  return `MY_AGENT_REVIEW_COMPLETE_${id}_${round}`;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    const stderr = "stderr" in error && typeof error.stderr === "string" ? error.stderr.trim() : "";
    return [error.message, stderr].filter(Boolean).join(": ");
  }
  return String(error);
}
