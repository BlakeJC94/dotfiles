import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";

export interface SubagentRunOptions {
  sessionId: string;
  cwd: string;
  provider: string;
  model: string;
  thinkingLevel: string;
  skillPath?: string;
  fullTools?: boolean;
  prompt: string;
  signal?: AbortSignal;
  onOutput?: (output: string) => void;
}

export function buildSubagentArgs(options: SubagentRunOptions): string[] {
  return [
    "--mode", "json", "--print", "--session-id", options.sessionId,
    "--model", `${options.provider}/${options.model}`,
    "--thinking", options.thinkingLevel,
    "--tools", options.fullTools ? "read,bash,edit,write,grep,find,ls" : "read,grep,find,ls",
    "--no-extensions", "--no-mcp",
    ...(options.skillPath ? ["--append-system-prompt", options.skillPath] : []),
    options.prompt,
  ];
}

export function withoutHerdrEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !key.startsWith("HERDR_")));
}

export async function runSubagent(options: SubagentRunOptions): Promise<string> {
  options.signal?.throwIfAborted();
  if (options.skillPath) readFileSync(options.skillPath, "utf8");
  const args = buildSubagentArgs(options);
  const env = withoutHerdrEnvironment(process.env);

  return await new Promise((resolve, reject) => {
    let child: ChildProcess;
    try {
      child = spawn("pi", args, { cwd: options.cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      reject(error);
      return;
    }

    let buffer = "";
    let output = "";
    let stderr = "";
    let assistantError: string | undefined;
    let exitCode: number | null = null;
    let aborted = false;
    let killTimer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      aborted = true;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child.kill("SIGKILL"), 5000);
    };
    const onAbort = () => stop();
    if (options.signal?.aborted) stop();
    else options.signal?.addEventListener("abort", onAbort, { once: true });

    const consume = (line: string) => {
      if (!line.trim()) return;
      let event: unknown;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (!isRecord(event)) return;
      if (event.type === "message_start") output = "";
      if (event.type === "message_update" && isRecord(event.assistantMessageEvent)) {
        const update = event.assistantMessageEvent;
        if (update.type === "text_delta" && typeof update.delta === "string") {
          output += update.delta;
          options.onOutput?.(output);
        }
      }
      if (event.type === "tool_execution_start") options.onOutput?.(`Tool: ${event.toolName}`);
      if (event.type !== "message_end" || !isRecord(event.message)) return;
      const message = event.message;
      if (message.role !== "assistant" || !Array.isArray(message.content)) return;
      assistantError = message.stopReason === "error" || message.stopReason === "aborted"
        ? String(message.errorMessage || `Subagent response ${message.stopReason}.`)
        : undefined;
      const text = message.content
        .filter((part): part is Record<string, unknown> => isRecord(part) && part.type === "text")
        .map((part) => typeof part.text === "string" ? part.text : "")
        .filter(Boolean)
        .join("\n");
      if (!text) return;
      output = text;
      options.onOutput?.(output);
    };

    child.stdout?.on("data", (chunk: Buffer) => {
      const lines = chunk.toString().split("\n");
      lines[0] = buffer + lines[0];
      buffer = lines.pop() ?? "";
      for (const line of lines) consume(line);
    });
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      options.signal?.removeEventListener("abort", onAbort);
      if (killTimer) clearTimeout(killTimer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      options.signal?.removeEventListener("abort", onAbort);
      if (killTimer) clearTimeout(killTimer);
      if (buffer.trim()) consume(buffer);
      exitCode = code;
      if (aborted) reject(new Error("Subagent was aborted."));
      else if (exitCode !== 0) reject(new Error(stderr.trim() || `Subagent exited with code ${exitCode ?? signal ?? "unknown"}.`));
      else if (assistantError) reject(new Error(assistantError));
      else resolve(output);
    });
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
