# Security

Most of this repository is prose, which carries no execution risk of its own. The code under `transforms/` does.

## What executes

The harness loaders under `transforms/*/src/`, and their tests.

`transforms/codex/src/hooks/corpus_iuris_session_start.py` is installed as a Codex session-start hook: it runs inside your session, on your machine, at your privilege, every time a session begins. It reads your global and project entrypoints, walks their `@import` graph, and injects the result into the session's context. Containment is by path: each import path must lie inside its corpus root once `..` is normalized away, and a symlink placed inside that root is followed wherever it points. In a project you have trusted, that includes symlinks the checkout ships, so its canon can draw any file you can read into the context. It is fail-closed by design: the loader injects nothing rather than injecting part of the canon.

`transforms/pi/src/extensions/corpus-iuris/` is installed as a pi extension: it runs inside pi, on your machine, at your privilege, in every session and every subagent. It injects canon under the same containment and fail-closed rules, a trusted project's coming from its `.pi/` or `.claude/` directory. It also imports the subagent example bundled with your pi release, which starts further `pi` processes at your privilege. The model may direct one to an agent definition the checkout ships in `.pi/agents/`. A confirmation precedes it only in an interactive session, only where the model leaves it on, and only where pi does not report the project trusted, which it also does for a checkout it had nothing to ask about. `CORPUS_IURIS=off` withholds the canon; the extension and its `subagent` tool still load.

## Supported versions

The tip of the default branch, and nothing else. §1 governs: there are no release branches, no back-ports, and no security patches to an earlier state of the corpus. If you are pinned to a commit, the remedy for a defect is to move to the tip.

## Reporting

Please do not open a public issue for anything that would give a working exploit to a reader before the fix lands. Anything else (a hook that refuses valid canon, a loader that is merely wrong) is an ordinary defect and belongs in an issue.

Expect a slow reply. This is maintained in the margins of other work; there is no team behind it, and there is no disclosure deadline I can promise to meet.
