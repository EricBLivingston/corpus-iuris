# Pi Transform

This package turns the shared Corpus Iuris sources into a pi installation. It ships no replacement for a user's live pi configuration: what it installs is merged into whatever that agent directory already holds. `AGENTS.md` beside this file governs work performed inside the transform.

## For an adopting pi

The root `installing.md` § The installation sequence governs the separation between the working clone, the installed corpus, and the user's live pi configuration, and its § On pi states what makes an artifact resident here.

`<agent-dir>` is pi's agent directory: `PI_CODING_AGENT_DIR` where set, else `~/.pi/agent`; `--agent-dir` overrides both.

When a user points pi at the repository URL, the expected journey is:

1. Obtain a local working copy and read the root `README.md`, `installing.md` and `adopting.md`, this file, and the `AGENTS.md` beside it.
2. Inspect the active agent directory and pi's own documentation read-only. Identify existing extensions, among them any that already registers a `subagent` tool, an existing `canon.md`, colliding agent and skill names, and required destinations.
3. Report the proposed bootstrap and ask the user explicitly before writing to the agent directory.
4. Two extensions registering `subagent` stop pi at startup, so with the user's approval remove any other, pi's own example at `extensions/subagent/` included, before copying this one. With approval, copy `src/extensions/corpus-iuris/` into `<agent-dir>/extensions/`. Pi discovers it there, so no registration step exists. Do not create `canon.md` yet.
5. Copy `rules/` and `reference/` into `<agent-dir>/corpus/`.
6. Write the installation's instance file: copy `src/instance-example.md` to `<agent-dir>/corpus/rules/instance.md` and refactor it for this installation, after the copy above so that the copy cannot overwrite it.
7. Admit rules one at a time, each given its `@import` line in `<agent-dir>/canon.md` only after its file is in place.
8. Install the skills and the agent definitions, reviewing each one first.
9. Start a session and confirm that no `Corpus Iuris was not loaded` message appears and that the session can quote the `Injected from` line naming `canon.md`.

## Where the pieces go

Paths beginning `src/` are this package's; the others are the repository root's.

| Piece | Destination |
| ---- | ---- |
| `src/extensions/corpus-iuris/` | `<agent-dir>/extensions/corpus-iuris/` |
| `rules/`, `reference/` | `<agent-dir>/corpus/` |
| the instance file, refactored from `src/instance-example.md` | `<agent-dir>/corpus/rules/instance.md` |
| the canon entrypoint, written by you | `<agent-dir>/canon.md` |
| each skill directory in `skills/` except `using-pi`, then each in `src/skills/` | `<agent-dir>/corpus/skills/<name>/` |
| each definition in `src/agents/` | `<agent-dir>/agents/` |
| MCP server configuration, if you want any | `<agent-dir>/mcp.json` |

`src/extensions/tests/` is not installed.

## The canon entrypoint

`canon.md` holds one `@import` line per admitted file, relative to the file declaring it:

```text
@import corpus/rules/<name>.md
@import corpus/rules/instance.md
```

Expansion is literal and in order, so the entrypoint's order is the corpus's reading order: place each import where the artifact should be read. An imported file may import in turn. Every import path must lie inside `<agent-dir>/corpus/`; a symlink found there is followed wherever it points.

## Project canon

The extension takes the project root to be the nearest ancestor of the session directory holding `.git`, else the session directory. It reads the first of these that applies, and never merges them:

1. `<root>/.pi/canon.md` and its imports. An empty file means no project canon.
2. Every `*.md` under `<root>/.claude/rules/`, in byte order of path, unless the root is your home directory.

Imports from `.pi/canon.md` must lie inside `<root>/.pi/` or `<root>/.claude/`, and those from a rules file inside `<root>/.claude/`. An import into a `.claude/` that does not exist is skipped. A symlink placed inside either directory is followed, so trusting a checkout admits whatever it links to.

Project canon is admitted only where pi holds a saved trust decision for exactly that root and the session is trusted. Pi does not ask on account of a canon, so run `/trust` in the project root, then restart pi. Until then the global canon loads alone and the session reports the omission. That grant is pi's whole project trust, so it also lets pi load the project's extensions, settings and MCP servers.

Project skills, agents and prompts are pi's own, under `.pi/`; those under `.claude/` are not read.

## What a session receives

With a `canon.md` in place, the extension adds its expansion to the system prompt. It offers the skills under `<agent-dir>/corpus/skills/` and lists the agents under `<agent-dir>/agents/`, and it does both with no `canon.md` at all. It registers the `subagent` tool from the example bundled with the running pi release, and pi stops at startup where that example cannot be loaded. Each subagent is a `pi` process on the same agent directory, so it loads the same canon; it keeps no session file of its own, its messages being saved in the top-level session's when it returns, and whatever would need a confirmation in it has nobody to give one.

A canon that is malformed, incomplete, cyclic, unreadable, over budget or importing from outside its root fails whole: no doctrine, no corpus skills, no agent list. An interactive session shows the reason; a headless one writes it to stderr and tells the model to report it.

`CORPUS_IURIS=off pi` starts a session without the canon, the corpus skills or the agent list, its subagents included. The `subagent` tool, the installed agent definitions and MCP servers stay, as does any `AGENTS.md` or `CLAUDE.md` pi loads on its own. Start a fresh session rather than resuming one, whose history may keep the canon. A value other than `on` or `off` stops pi.

## Skills, commands and agents

Each command arrives as a skill: type `/skill:<name>` followed by its arguments. Pi leaves `$ARGUMENTS` in the body as written, which the instance file resolves.

An agent definition's tool list is kept as a pi `tools` list. It guards against mistakes only: an agent with `bash` can still start a `pi`. An agent whose source definition bars tools (`disallowedTools`) reaches only MCP tools of `direct` exposure and no MCP resource tools.

Do not install `skills/using-pi/`, which would have a pi session drive pi.

Works differently:

- A command the text names as `/<name>` is typed `/skill:<name>`.
- Where a skill asks through `AskUserQuestion`, which pi lacks, the question comes in the reply.
- A dispatch blocks until it returns, so `orchestrate` waits for each phase's audit.
- A run audit needs a saved session: one started with `--no-session` keeps no record of its delegates.
- Pi loads no project memory file by itself: import it from `.pi/canon.md`, or configure an MCP store.

## The baseline stands alone

The baseline requires no MCP server, so `mcp.json` is optional. The instance example names some; delete the rows whose tool you do not install. Pi names an MCP tool `mcp__<server>__<tool>`, turning hyphens into underscores, and `"exposure": "direct"` declares it to the model like a built-in tool.

## Source provenance

The public transform is authored in a private publish staging tree and promoted into this repository after review. That maintainer publication pipeline is not the adopter's workflow: adopters work from their clone and promote vetted artifacts into their own installed corpus as described above.
