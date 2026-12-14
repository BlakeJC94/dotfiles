import assert from "node:assert/strict";
import { test } from "node:test";

import { buildSubagentArgs, withoutHerdrEnvironment } from "../subagent-process.ts";

const options = {
  sessionId: "review-cycle-1",
  cwd: "/work/project",
  provider: "provider",
  model: "model",
  thinkingLevel: "high",
  skillPath: "/home/user/.agents/skills/my-reviewer/SKILL.md",
  prompt: "Review the changes read-only.",
};

test("subagent uses a resumable isolated Pi session with read-only tools", () => {
  const args = buildSubagentArgs(options);

  assert.ok(args.includes("--session-id"));
  assert.ok(args.includes(options.sessionId));
  assert.ok(args.includes("--no-extensions"));
  assert.ok(args.includes("--no-mcp"));
  assert.ok(args.includes("read,grep,find,ls"));
  assert.ok(args.includes(options.prompt));
});

test("subagent environment strips Herdr integration variables only", () => {
  assert.deepEqual(withoutHerdrEnvironment({
    HERDR_ENV: "1",
    HERDR_SOCKET_PATH: "/tmp/herdr.sock",
    PATH: "/bin",
    OPENAI_API_KEY: "secret",
  }), {
    PATH: "/bin",
    OPENAI_API_KEY: "secret",
  });
});
