# Codex Transform

This package turns the shared Corpus Iuris sources into a Codex installation. It ships no replacement for a user's live Codex configuration: what it installs is merged into whatever that home already holds. `AGENTS.md` beside this file governs work performed inside the transform.

## For an adopting Codex

The root `installing.md` § The installation sequence governs the separation between the working clone, the installed corpus, and the user's live Codex configuration, and its § On Codex states what makes an artifact resident here.

When a user points Codex at the repository URL, the expected journey is:

1. Obtain a local working copy and read the root `README.md`, `adopting.md`, this file, and `AGENTS.md`.
2. Inspect the active Codex home and current official Codex documentation read-only. Identify active configuration layers, existing hooks, collisions, and required destinations.
3. Report the proposed bootstrap and ask the user explicitly before writing to user-level Codex configuration.
4. With approval, install and register only the inert SessionStart loader, `src/hooks/corpus_iuris_session_start.py`. The loader imports the standard library's `tomllib`, so register an interpreter at Python 3.11 or newer; on an older one, first modify the loader to read `config.toml` with a parser that interpreter has. Do not create or populate `canon.md` merely to make the hook appear complete.
5. Copy the corpus into the production corpus root, preserving source-relative paths and running the copy model the root `installing.md` carries. The corpus is this repository's artifact tree (every directory whose contents an admission could name), as against the documents at the repository root, which are read rather than installed.
6. Write the installation's instance file: copy `src/instance-example.md` to `rules/instance.md` inside the production corpus root and refactor it for this installation, after the copy above rather than before it: written after, it is independent of whether the copy landing on that root overlays or mirrors. It resolves the `{placeholders}` and the generic slots every other file leaves open; the doctrinal core carries unchanged behind it.
7. Admit rules one at a time, each given its `@import` line in `canon.md` only after its file is in place. `AGENTS.md § Admit or defer` gives the order and why it is not negotiable.
8. Install the custom-agent definitions from `src/agents/` where Codex discovers them, reviewing each one first.

## Where the pieces go

| Piece | Destination |
| ---- | ---- |
| the corpus tree | the production corpus root |
| the instance file, refactored from `src/instance-example.md` | `rules/instance.md` inside that root |
| the SessionStart loader | wherever the active Codex home registers hooks |
| each definition in `src/agents/` | where Codex discovers custom agents |
| each selected skill directory in `skills/` | `<codex-home>/skills/<name>/` |
| each `<name>.md` in `commands/` | `<codex-home>/skills/<name>/SKILL.md` (needs conversion from stand-alone file to skill folder) |

The loader takes the Codex home from `CODEX_HOME`, falling back to the parent of the directory it sits in. Therefore, leaving `CODEX_HOME` unset is correct only where the loader lives one level below the Codex home, as `<codex-home>/hooks/`. Set it explicitly for any other placement: a Codex home resolved one level too high finds no `canon.md` and exits successfully with no output, which is indistinguishable from the empty-canon state below. It takes the corpus root from `CORPUS_IURIS_ROOT`, falling back to `<codex-home>/corpus`. The production root may live wherever the installation chooses; set `CORPUS_IURIS_ROOT` rather than deriving a path from the checkout.

The loader reads `<codex-home>/canon.md` in every session. It looks for `<project-root>/.codex/canon.md` at the nearest checkout root containing `.git`, or in the session directory when there is no checkout. It reads that project canon only when `<codex-home>/config.toml` carries the `trusted` decision Codex saves through its normal trust dialog for that exact checkout. A saved grant or revocation applies at the next matching SessionStart. The project entrypoint must resolve inside the checkout's own `.codex/` directory, and each import path must lie inside it; a symlink placed there, to a file or a directory, is followed wherever it points, so trusting a checkout admits whatever its `.codex/` links to.

Codex discovers custom agents at `<codex-home>/agents/*.toml` for a personal installation, or `.codex/agents/*.toml` for one project: one file per agent, and the `name` key inside the file is the identifier rather than the filename. That is Codex's own admission channel: an agent definition takes it instead of a `canon.md` import.

## Initial scope

The first cut covers the corpus files this repository publishes: the tree as it stands beside this transform is the set.

That set's doctrinal core carries rather than being corrected provision by provision. The upstream refactor moved the harness particulars out of those files and into the instance ambit, so what a Codex installation owes them is not a corrected copy but an instance file naming its own referents; this transform ships an example rather than a filled one. Custom-agent definitions are neither deferred nor authored here: they arrive already transposed, per AGENTS.md § What `src/` holds. Skills are native Codex discovery artifacts: an installation that selects one copies its directory unchanged to `<codex-home>/skills/<name>/`. Every other artifact an admitted source merely names remains a deferred dependency.

Exclude `using-codex` from Codex skill discovery during installation and refresh. Under ※2, Codex invokes its own subagents through the harness. The shared skill is for other harnesses that engage Codex as a peritus. If the adoption ledger identifies an existing copy, propose removing it from discovery through `AGENTS.md` § Touching live Codex configuration.

## Why the bootstrap is safe

Install and register the user-level SessionStart loader before admitting any doctrine. With empty or absent global canon and a confirmed absent project canon, the loader exits successfully without output. For a direct check, supply the intended absolute working directory as `cwd` in the hook payload.

Without a saved grant for a known project canon, the loader keeps valid global doctrine and adds an omission notice to the session. A notice can appear by itself when there is no doctrine to inject. The assistant reports the known omission and reason in its first user-facing reply.

A non-empty canon that is malformed, incomplete, cyclic, unreadable, or over budget fails closed, as does one with an import path outside the corpus root: no partial doctrine is injected, and Codex surfaces a warning.

## The baseline stands alone

The baseline must work without optional MCP servers, private skills, custom agents, or trusted project hooks. The supplied loader is inert infrastructure until imports are added, and an optional capability may enhance the installation only where its absence has an explicit fallback.

## Codex references

- [Custom instructions with AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)
- [Advanced configuration](https://learn.chatgpt.com/docs/config-file/config-advanced)
- [Hooks](https://learn.chatgpt.com/docs/hooks)
- [Subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents)

## Source provenance

The public transform is authored in a private publish staging tree and promoted into this repository after review. That maintainer publication pipeline is not the adopter's workflow: adopters work from their clone and promote vetted artifacts into their own installed corpus as described above.
