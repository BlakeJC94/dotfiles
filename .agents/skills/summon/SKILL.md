---
name: summon
description: "Prepare and relay a task to a new Pi agent with `herdr-summon`, including local or remote Herdr targets. Use when asked to /skill:summon <skill-name> or to delegate a skill-bearing task. Requires HERDR_ENV=1."
disable-model-invocation: true
---

# Summon a skill-bearing agent

Input: a skill name, optionally followed by instructions for that agent. If the
name is missing or the requested skill is not discoverable, ask for a valid
name. Do not summon `summon` recursively. Treat the remainder as delegated task
context, not as a shell command.

1. Prepare a concise handoff from the current conversation: the user's goal,
   delegated task, exact files/diff or scope, cwd and branch when relevant,
   decisions, constraints/approvals, checks, and remaining work. Include only
   context the new agent needs. It cannot see this conversation. If scope is
   unclear, ask before starting it.
2. Verify `HERDR_ENV=1` before invoking `herdr-summon`; the command also checks
   this before doing any work. Do not manually reproduce its Herdr operations.
3. Choose a useful unique name when a workflow requires one. Otherwise let the
   command generate it. Run:

   ```bash
   herdr-summon [--name <agent-name>] [--tab current|new] [target-options] \
     <skill-name> "<task and handoff>"
   ```

   `current` splits a sibling pane and is the default. `new` creates a tab in
   the target workspace. The default is to preserve the current cwd and not move
   focus. Use `--direction right|down` only for a current-tab split.

4. For another saved Herdr machine, pass `--machine <label>`. A remote
   current-tab target requires `--pane <remote-pane-id>`. A remote new tab
   requires `--workspace <remote-workspace-id>` and `--cwd <remote-path>`.
   Never reuse local Herdr IDs remotely. Use a new tab only when requested or
   when the workflow calls for one.
5. The command starts Pi, invokes `/skill:<skill-name> <task>`, waits, and prints
   the agent identity and output. Read the reported state and actual response;
   an idle state or successful command alone does not prove useful completion.
   On a timeout or stalled prompt, inspect the command's emitted state/output
   before deciding what to do. Never blindly rerun a possibly delivered task.
6. Leave the created pane or tab available. Do not close existing agents or
   forward unrelated conversation context.
