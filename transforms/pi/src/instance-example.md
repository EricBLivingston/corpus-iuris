# Instance Precepts — Dev Box

## Refinements

| Token | Intent on this installation |
| ---- | ---- |
| ※1 | Where pi's `grep`, `find` and `ls` are inactive, their default, search runs in the shell. |
| ※3 | The `subagent` tool returns when its children finish; a returned delegate has exited and cannot be asked again. A dispatch's `description` label is the first line of its `task`. |
| ※6 | The durable knowledge store is the knowledge MCP; search it with `mcp__knowledge__search_unified`. Query with a phrase or a question; a single keyword ranks poorly. |
| ※7 | The main agent reads a `SKILL.md`, a command's included, to invoke it. |
| ※13 | There are no context-free subagents. |
| ⊢2 | The periti are Gemini, whose skill is `using-gemini`, and Codex, whose skill is `using-codex`. |
| ⊨1 | The language-server-backed symbolic toolserver is Serena; prefer its symbolic tools over their built-in and shell equivalents. |
| ※md1 | The Markdown linter is `rumdl`: `rumdl check <path>` and `rumdl fmt <path>`. |

In a command skill, `$ARGUMENTS` is the text following the skill block.

The session scratchpad is a directory the main agent creates with `mktemp -d` when a step first needs one, and passes to its delegates by absolute path.

## Placeholders (⊬§13)

Resolved on demand by commands, skills and project-ambit provisions; a loaded consumer is not required.

| Placeholder | Resolves to |
| ---- | ---- |
| `{harness-root}` | `.pi` |
| `{core-rubric}` | `~/.pi/agent/AGENTS.md`, the always-loaded global guidance file. |
| `{rules-root}` | `~/.pi/agent/corpus/rules/` |
| `{reference-root}` | `~/.pi/agent/corpus/reference/`, reference artifacts not auto-loaded. |
| `{skill-root}` | `~/.pi/agent/corpus/skills/` |
| `{agent-root}` | `~/.pi/agent/agents/` |
| `{command-root}` | `~/.pi/agent/corpus/skills/`, shared with `{skill-root}`. Commands resolve to skills. |
| `{analysis-root}` | `.pi/.analysis`, relative to the project root. |
| `{delegate-log-root}` | The dispatching session's own file, `$PI_SESSION_FILE`, resolved to its path before the dispatch: a subagent has none. Each `subagent` tool result in it is one long line whose `message.details.results[]` holds one delegate each: `agent`, `task` and `messages`, a nested dispatch being a `subagent` tool result among those `messages`, with its own `details.results[]`. Extract with `jq`. |
