---
name: "herdr-pi-role-handoff"
description: "Start Pi role agents in Herdr tabs, including one-consumer-per-branch fleets. Recover rejected concurrent summons, startup failures, batch timeouts, and uncertain task delivery without duplicate agents or prompts."
version: 4
created: "2026-11-19"
updated: "2026-12-07"
---
## When to Use
Use only when the user explicitly authorizes Herdr agent startup and the requested layout. Follow the installed Herdr skill, current CLI help, and current approval boundaries.

## Procedure
1. Verify HERDR_ENV=1, workspace, caller pane, live workflow agents, approvals, assigned scopes, and deliverables. Register a useful coordinator name.
2. For a coding fleet, allocate unique branches and isolated worktrees first. Inspect disk and tracked checkout size. If full monorepo copies are excessive, use standard sparse worktrees with the consumer and shared framework sources.
3. To materialize a new sparse worktree, use git worktree add --no-checkout, set its cone, then git -C NEW_WORKTREE read-tree -mu HEAD. Confirm the new checkout is clean. Sparse-checkout set alone may leave a no-checkout worktree's index empty. Never apply this initialization to a developer's existing dirty worktree.
4. Prefer my_agent_summon for authorized role startup. Serialize summons because concurrent calls can be rejected. Use short completed batches rather than a single long loop.
5. Include the complete plan path, unique consumer, branch/worktree, current approvals, unresolved gates, exact allowed checks, prohibited actions, draft-PR requirement, and required handoff. Children do not inherit parent history or approvals. If tab startup inherits the caller cwd, require every shell command to cd to the allocated checkout and all file operations to use its absolute paths.
6. Inspect returned child IDs and live state after any startup error, cancellation, or timeout. Use herdr pane process-info --pane ID and visible output. Never bypass startup errors or approval gates with raw shell launches. Never resend uncertain work automatically.
7. If a tool batch times out, recover the roster from tool responses and live agents before another launch. A created idle Pi may never have received role activation or its task. Distinguish shell-only, inactive registration, role-ready, task-delivered, and completed states.
8. Use my_agent_communicate only for known workflow members that are idle/done. Do not interrupt working or blocked children. Keep managed my_agent_review in coder tasks.
9. Track each consumer, agent, pane/tab, branch/worktree, delivery state, and verified outcome in the coordinator-owned checklist. Do not let many agents concurrently rewrite that shared file. A tick means verified completion, not successful launch.
10. Verify one unique live coder tab per assigned consumer and preserve caller focus. Report actual completion and environmental blockers separately from launch success.

## Pitfalls
- A timed-out codemode script may roll back store() roster updates while external launches remain applied. Short completed batches reduce the recovery surface.
- A visible idle Pi is not proof of an active role registration or task delivery. An agent_not_ready response must not be bypassed by sending the same task through another shell route.
- Old Herdr versions may report agent_pane_busy for an idle shell. Inspect live process/state and use the authorized startup surface; never use a raw shell workaround to bypass a current startup or approval gate.
- A slash-command role activation can finish without the working-state transition expected by agent prompt --wait. Inspect activation confirmation instead of automatically resending.
- my_agent_communicate can time out while a child continues legitimate work. A visible task and acknowledgement prove delivery; timeout alone does not prove failure. Log String(error), not JSON-stringified Error objects, which lose the message.
- Parent-to-child message waits and child-to-busy-parent handoffs can wait on each other. Require final pane handoffs when the coordinator is collecting a fleet; do not ask children to message a working coordinator.
- If the developer explicitly relaxes runtime or formatting gates, reconcile contradictory plan paragraphs before dispatch. Keep source completion, runtime verification, publication, and merge status distinct; never relabel an unavailable check as passed.
- Formatter-rendered Markdown can wrap checklist paths onto another line. Parse whitespace around inline path spans rather than assuming the whole heading is on one line.
- Keep persistent codemode state compact. A full store can fail after successful external edits; inspect the saved artifact and continue verification instead of replaying the mutation.
- Runtime provisioning must be checked before declaring a migration verified. Do not change repository Python pins or install dependencies merely to work around a blocked import check without approval.
## Verification
1. Every assigned consumer maps to one unique live coder tab, branch, and isolated checkout.
2. Each task includes the plan path, current approvals, scope, required checks, and forbidden execution.
3. Recovered launches are inspected before retry; no duplicate consumer assignment is created.
4. The shared checklist records assignments without marking unverified or blocked work complete.
5. The final report distinguishes fleet launch, code completion, review, import verification, and PR creation.