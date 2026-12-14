import { getMarkdownTheme, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Markdown, Text, matchesKey, truncateToWidth, wrapTextWithAnsi, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { buildReviewPrompt, getReviewState } from "./review-state.ts";
import { getSubagentTasks } from "./subagent-task.ts";
import { getLiveReviewOutput, getReviewControls, subscribeReviewViews } from "./review-view-state.ts";

export function registerReviewNavigation(pi: ExtensionAPI): void {
  let viewing = false;
  let context: ExtensionContext | undefined;
  const updateIndicator = () => {
    if (context?.mode !== "tui") return;
    const reviews = getReviews(context.sessionManager.getBranch());
    const latest = reviews.at(-1);
    context.ui.setStatus("my-agent-reviewer", latest
      ? `${latest.name} · ${reviewStatus(latest)} · Ctrl+N inspect`
      : undefined);
  };
  const unsubscribe = subscribeReviewViews(updateIndicator);
  pi.on("session_start", (_event, ctx) => {
    context = ctx;
    ctx.ui.setWidget("my-agent-tabs", undefined);
    updateIndicator();
  });
  pi.on("session_tree", (_event, ctx) => { context = ctx; updateIndicator(); });
  pi.on("session_shutdown", (_event, ctx) => {
    unsubscribe();
    context = undefined;
    ctx.ui.setStatus("my-agent-reviewer", undefined);
  });
  const inspect = async (ctx: ExtensionContext, direction: 1 | -1) => {
    if (viewing) return;
    viewing = true;
    try { await openReviewerViewer(ctx, direction); }
    finally { viewing = false; }
  };
  pi.registerShortcut("ctrl+n", {
    description: "Inspect subagents in a read-only float",
    handler: async (ctx) => inspect(ctx, 1),
  });
  pi.registerShortcut("ctrl+p", {
    description: "Inspect previous subagent",
    handler: async (ctx) => inspect(ctx, -1),
  });
}

async function openReviewerViewer(ctx: ExtensionContext, direction: 1 | -1): Promise<void> {
  const reviews = getReviews(ctx.sessionManager.getBranch());
  if (!reviews.length) {
    ctx.ui.notify("No subagents in this session.", "info");
    return;
  }
  let unsubscribe: (() => void) | undefined;
  try {
    await ctx.ui.custom<void>((tui, theme, _keybindings, done) => {
      let index = direction > 0 ? reviews.length - 1 : 0;
      let offset = 0;
      let maxOffset = 0;
      let pageSize = 1;
      let follow = true;
      let messages: { id: string; input: string; output: string; inputView: Markdown; outputView: Markdown } | undefined;
      unsubscribe = subscribeReviewViews(() => tui.requestRender());
      const current = () => getReviews(ctx.sessionManager.getBranch()).find((review) => review.id === reviews[index].id) ?? reviews[index];
      return {
        render(width: number): string[] {
          const state = current();
          const inner = Math.max(1, width - 4);
          const height = Math.max(6, Math.floor(tui.terminal.rows * 0.8));
          const output = getLiveReviewOutput(state.id) ?? state.feedback ?? "Waiting for subagent output…";
          if (!messages || messages.id !== state.id || messages.input !== state.input) {
            const markdownTheme = getMarkdownTheme();
            messages = {
              id: state.id, input: state.input, output,
              inputView: new Markdown(state.input, 1, 1, markdownTheme, {
                color: (text) => theme.fg("userMessageText", text),
                bgColor: (text) => theme.bg("userMessageBg", text),
              }, { preserveOrderedListMarkers: true, preserveBackslashEscapes: true }),
              outputView: new Markdown(output, 1, 0, markdownTheme),
            };
          } else if (messages.output !== output) {
            messages.output = output;
            messages.outputView.setText(output);
          }
          const body = [
            theme.bold(theme.fg("muted", " Input · parent request")),
            ...messages.inputView.render(inner),
            "",
            theme.bold(theme.fg("accent", state.paneId ? " Output · legacy Herdr capture" : ` Output · ${state.name.toLowerCase()}`)),
            "",
            ...(state.paneId ? new Text(output, 1, 0).render(inner) : messages.outputView.render(inner)),
            "",
          ];
          const controls = getReviewControls(state.id);
          const hints = ["q/Esc close"];
          if (controls && !controls.exited) hints.push(controls.interrupted ? "Enter continue · d/Q kill" : "C interrupt · d/Q kill");
          else hints.push("d/Q exit");
          hints.push("Wheel/↑↓/PgUp/PgDn scroll", "Ctrl+N/P inspect another");
          const footer = wrapTextWithAnsi(hints.join(" · "), inner).slice(0, Math.max(1, height - 4));
          pageSize = Math.max(1, height - 3 - footer.length);
          maxOffset = Math.max(0, body.length - pageSize);
          offset = follow ? maxOffset : Math.min(offset, maxOffset);
          const border = "─".repeat(Math.max(0, width - 2));
          return [
            theme.fg("dim", `┌${border}┐`),
            `│ ${truncateToWidth(`${state.name} ${index + 1}/${reviews.length} · ${reviewStatus(state)}`, inner, "", true)} │`,
            ...body.slice(offset, offset + pageSize).map((line) => `│ ${truncateToWidth(line, inner, "", true)} │`),
            ...footer.map((line) => `│ ${theme.fg("dim", truncateToWidth(line, inner, "", true))} │`),
            theme.fg("dim", `└${border}┘`),
          ].map((line) => truncateToWidth(line, width));
        },
        handleInput(data: string): void {
          const controls = getReviewControls(current().id);
          if (matchesKey(data, "escape") || data === "q") { done(); return; }
          if (data.toLowerCase() === "c") controls?.interrupt();
          else if (matchesKey(data, "enter")) controls?.continue();
          else if (data.toLowerCase() === "d" || data === "Q") {
            controls?.exit();
            done();
            return;
          }
          else if (matchesKey(data, "ctrl+n") || matchesKey(data, "ctrl+p")) {
            index = (index + (matchesKey(data, "ctrl+n") ? 1 : -1) + reviews.length) % reviews.length;
            follow = true;
          } else if (matchesKey(data, "up") || matchesKey(data, "pageUp")) {
            offset = Math.max(0, offset - (matchesKey(data, "up") ? 1 : pageSize));
            follow = false;
          } else if (matchesKey(data, "down") || matchesKey(data, "pageDown")) {
            offset = Math.min(maxOffset, offset + (matchesKey(data, "down") ? 1 : pageSize));
            follow = offset === maxOffset;
          } else if (matchesKey(data, "home")) { offset = 0; follow = false; }
          else if (matchesKey(data, "end")) follow = true;
          else return;
          tui.requestRender();
        },
        handleMouse(event: TuiMouseEvent) {
          if (event.type !== "wheel") return undefined;
          offset = Math.max(0, Math.min(maxOffset, offset + (event.wheelDelta ?? 0)));
          follow = offset === maxOffset;
          tui.requestRender();
          return { handled: true };
        },
        invalidate() { messages = undefined; },
      };
    }, { overlay: true, overlayOptions: { anchor: "center", width: "90%", maxHeight: "80%", margin: 1 } });
  } finally { unsubscribe?.(); }
}

interface InspectedAgent {
  id: string;
  name: string;
  input: string;
  status: string;
  feedback?: string;
  paneId?: string;
  exited?: boolean;
}

function reviewStatus(review: InspectedAgent): string {
  const controls = getReviewControls(review.id);
  if (review.exited || controls?.exited) return "exited";
  if (controls?.interrupted) return "interrupted";
  if (review.status === "waiting") return "working";
  if (review.status === "completed") return "done";
  return review.status;
}

function getReviews(branch: readonly unknown[]): InspectedAgent[] {
  const byId = new Map<string, InspectedAgent>();
  for (const entry of branch) {
    const state = getReviewState([entry]);
    if (state) byId.set(state.id, { ...state, name: "Reviewer", input: buildReviewPrompt(state) });
    for (const task of getSubagentTasks([entry])) {
      byId.set(task.id, { id: task.id, name: "Subagent", input: task.task, status: task.status, feedback: task.output });
    }
  }
  return [...byId.values()];
}
