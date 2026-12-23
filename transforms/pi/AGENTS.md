# Pi Transposition Guide

This guide is working discipline for the pi transform: what may change on the way from the shared sources into a live pi installation, and how a live agent directory is touched. The guide itself is not part of the installed corpus. `README.md` carries the adoption sequence.

## Scope

Resynchronization after upstream changes is normal, so **minimum-necessary change** is the governing criterion: every edit to a copied file is a divergence that must be reconciled at every later refresh, and must earn that permanent cost. An installation's own facts belong in its instance file, where a keyed entry merges with a later upstream revision instead of colliding with it.

- Work only from sources present in this clone. A missing source is deferred.
- Staging, `<agent-dir>/corpus-staging/`, is this installation's staging surface in the sequence `../../installing.md § The installation sequence` sets out. Rebuild it from the clone for every refresh; it is disposable processing material, never canon.
- Writing outside the clone, or changing user-level pi configuration, requires explicit user authorization.
- Style, wording preference, exposition, clarification, and cosmetic consistency never justify a delta. Preserve formatting; do not reflow carried text.
- Prefer deleting or narrowly substituting a false clause over rewriting its sentence, paragraph, or section.

## Admit or defer

Corpus files are copied verbatim, `{placeholders}` and all, and the instance file resolves the placeholders once for every file that writes them. Copying is not admission: a rule is **admitted** only when its `@import` is written in `canon.md`, and is otherwise **deferred**.

The loader fails closed: an import written ahead of its file rejects the entire canon rather than the one entry. Defer any artifact whose file is not yet in place, and treat a reference to an unavailable skill, agent, MCP server or reference file as a deferred dependency rather than as grounds to withhold or alter the referring content.

A provision that is merely generic where pi is specific, or that pi contradicts outright, is neither deferred nor edited: it takes a keyed entry in the instance file. `../../adopting.md § Taking a provision you do not want as written` sets that route against its alternatives.

Amending a copied file is the escape hatch, and it should stay empty. A span pi makes factually false is wrong on every harness other than the one it was written for, so report it upstream. Correct it locally only where waiting is not an option, confine the correction to the false span, and drop it when the upstream fix lands.

## Refreshing through staging

Begin from the new source artifact and reapply only the local corrections that remain necessary; never merge old local prose wholesale into a new source.

1. Refresh the clone and record its revision outside the resident canon.
2. Rebuild staging as a clean copy of what `README.md § Where the pieces go` installs from the clone, in the installed layout.
3. Apply only necessary pi corrections in staging. Keep the instance file's local facts: a refresh must not overwrite them.
4. Resolve the existing `canon.md` against staging, then choose any newly staged rules to admit.
5. Diff staged files against their release counterparts and account for every delta.
6. Promote validated outputs. Inspect a colliding skill's or agent's whole content, preserve locally owned content, and defer the incoming artifact until the user decides. Keep a ledger outside the resident canon mapping each selected source to its destination, revision and retained corrections. Remove a vanished release artifact only where that ledger shows this installation took it from the release.
7. Start a session and confirm the selected canon is injected once, in the session and in a subagent.

The extension is replaced whole on a refresh. It loads pi's bundled subagent example from whichever release is running, so a pi update can break it: after one, start pi and dispatch a subagent. `src/extensions/tests/` exercises the extension against an installed `pi` with no paid call: `node --test transforms/pi/src/extensions/tests/*.test.ts`, from the clone's root.

## Touching live pi configuration

1. Resolve the agent directory without assuming the default: `PI_CODING_AGENT_DIR` or `--agent-dir` may have moved it.
2. Inspect each target before proposing an edit, and check whether an installed extension, agent or skill already claims a name this package declares.
3. Explain material conflicts and obtain explicit user authorization for the proposed live changes.
4. Merge minimally. Never replace a whole configuration file the installation already owns.
5. Preserve unrelated content and stricter safety settings.
6. Report applied, skipped, deferred, and conflicting items separately.

Superseded configuration is removed as part of an authorized migration and not otherwise.

A broken extension stops pi at startup, and `--no-extensions`, which pi may suggest, also drops every other extension, safety ones included. Fix or remove the failing extension's directory instead.

## What `src/` holds

`src/` holds installed runtime artifacts and their tests. `src/extensions/` holds the loader extension; `src/agents/` holds one pi definition per corpus agent and `src/skills/` one skill per published command, each generated from its corpus original before this package reached you. `src/instance-example.md` is the one exception: another installation's filled instance file, copied out and refactored rather than installed as it stands. A definition may depend on a source-harness feature that pi lacks, so read each before installing it; in the usual case install it as it stands.
