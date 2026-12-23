---
name: using-pi
description: "Documents pi invocation: the canonical shapes, the provider/model pair and the auth posture live here (⊢2). Use pi for large-scale, low-effort reading: file sweeps, bulk content assays, per-file triage across hundreds of targets. Use pi for an in-place bulk edit only when a recipe fully specifies the transformation and no site calls for judgement; every other bulk edit goes to Gemini, the stronger model. pi is model-agnostic; it drives any OpenRouter model, tuned here for high volume, low latency, and thus low cost."
---

# Using Pi Skill

Headless `pi -p` only; nothing here describes the interactive TUI.

## Workflow

1. Pick the provider/model pair, then the Case; copy its shape from § Invocation Floor (⊢2).
2. Everything downstream of the call is shared with every peritus: {reference-root}/periti-workflow.md.

## Provenance

pi is <https://pi.dev/>.

## Model Selection

`pi --list-models` prints one row per model of each provider it holds credentials for; `| awk '$1=="openrouter"'` narrows it to OpenRouter. Before a batch rides on a model outside the § Invocation Floor table, spend one Case 1 call on it.

## Invocation Floor

Vary only the task text, the model and the shell-side paths. Run each shape as one blocking foreground call at the harness's maximum wait; pi print mode sets no wall-clock cap.

pi has no built-in approval gate and no sandbox: in a headless shape a tool call the model elects runs unasked, with the invoking user's permissions. Every shape therefore passes `--no-tools`; put everything the answer needs in the call, file contents attached as `@file`: interpolated into one argument, a file over 128 KiB fails with `Argument list too long`. `--no-extensions --no-mcp --no-skills --no-prompt-templates --no-approve` keep configured and project-local resources out of the call, and `--no-context-files` stops pi loading `AGENTS.md` / `CLAUDE.md` from cwd and every ancestor. Every `pi … -p` call takes `</dev/null`: print mode reads a non-tty stdin to EOF, and the harness's stdin socket never reaches EOF. Stderr goes to its own file; a non-zero exit or empty stdout is failure.

| Placeholder | Model identifier |
| ---- | ---- |
| `{pi-micro}` | `meta/muse-ember-1.1` |

Live guidance uses the placeholder, never the literal; `{…-root}` placeholders resolve in the instance ambit.

### Case 1 — answer to stdout

```bash
# Foreground only; sustain the wait by whatever mechanism this harness provides; pi print mode sets no wall-clock cap
S=/absolute/path/to/scratchpad
out=$(pi --provider openrouter --model {pi-micro} --no-tools --no-context-files \
  --no-extensions --no-mcp --no-skills --no-prompt-templates --no-approve \
  -p "Reply with exactly: OK" </dev/null 2>"$S/pi.err"); rc=$?
if [ "$rc" != 0 ] || [ -z "$out" ]; then echo "pi FAILED (rc=$rc)" >&2; cat "$S/pi.err" >&2
else printf '%s\n' "$out"
fi
```

### Case 2 — one call per file, answers to a scratch file

One call per file keeps each context small and isolates a failure to one row.

```bash
ROOT=/absolute/path/to/tree
OUT=/absolute/path/to/scratchpad/assay.tsv
: > "$OUT"

for f in "$ROOT"/src/*.rs; do
  [ -s "$f" ] || { echo "pi FAILED: missing or empty $f" >&2; continue; }
  ans=$(pi --provider openrouter --model {pi-micro} --no-tools --no-context-files \
    --no-extensions --no-mcp --no-skills --no-prompt-templates --no-approve \
    @"$f" -p "Answer in one word, yes or no — does the attached file open a network connection?" </dev/null 2>"$OUT.err"); rc=$?
  if [ "$rc" != 0 ] || [ -z "$ans" ]; then echo "pi FAILED on $f (rc=$rc)" >&2; cat "$OUT.err" >&2; continue; fi
  printf '%s\t%s\n' "$f" "$ans" >> "$OUT"
done

[ -s "$OUT" ] || echo "pi sweep produced nothing" >&2
```

Grep `$OUT` rather than printing it whole.

### Case 3 — in-place bulk edit, one call per file

```bash
ROOT=/absolute/path/to/tree
FILES="$ROOT/src/loader.py $ROOT/src/runner.py $ROOT/src/cli.py"   # enumerated, never discovered
STAGE=/absolute/path/to/scratchpad/pi-stage
DIFF=$STAGE/bulk-edit.diff
mkdir -p "$STAGE"; : > "$DIFF"

for f in $FILES; do
  [ -s "$f" ] || { echo "pi FAILED: missing or empty $f" >&2; continue; }
  new=$(pi --provider openrouter --model {pi-micro} --no-tools --no-context-files \
    --no-extensions --no-mcp --no-skills --no-prompt-templates --no-approve \
    @"$f" -p "Rewrite the attached file, replacing every whole-word occurrence of the identifier load_cfg with load_config, in code, comments and strings alike. Leave every other character unchanged. Reply with the complete rewritten source and nothing else: no code fences, no commentary." </dev/null 2>"$STAGE/pi.err"); rc=$?
  if [ "$rc" != 0 ] || [ -z "$new" ]; then echo "pi FAILED on $f (rc=$rc)" >&2; cat "$STAGE/pi.err" >&2; continue; fi
  case "$new" in '```'*) echo "pi FAILED: fenced reply on $f" >&2; continue ;; esac
  s=$STAGE$f; mkdir -p "${s%/*}"
  printf '%s\n' "$new" > "$s"
  diff -u "$f" "$s" >> "$DIFF"
done
[ -s "$DIFF" ] || echo "pi FAILED: no file changed" >&2
```

Read `$DIFF`; once every hunk is the edit asked for, write back in a separate call, re-declaring `FILES` and `STAGE`:

```bash
for f in $FILES; do [ -f "$STAGE$f" ] && mv "$STAGE$f" "$f"; done
```

A hunk at a file's end can be an artifact: `$(…)` strips trailing newlines and `printf` restores exactly one. `{pi-micro}` drops a file's leading blank lines; a hunk doing so is no part of the edit.

## Unexercised Surface

`--mode rpc`, structured request and response over stdio, is documented by pi and used by no shape; probe it once before a batch depends on it, and record the outcome here.

## Auth and Trusted Input

Credentials live in `~/.pi/agent/auth.json` (mode 600); `OPENROUTER_API_KEY` is honoured as well. A `key` in `auth.json` prefixed `!` is a command pi runs when the key is first needed, caching its output for the process (pi's `docs/providers.md`). In `models.json` an `apiKey` or header prefixed `!` is likewise a command, and `$VAR` interpolates from the environment (`docs/models-configuration.md`). Both files are therefore trusted input: never write either from model-generated or delegate-supplied content, and never point pi at a configuration tree you did not author.

## Triage

A failed call explains itself on stderr.

- `No API key found` is an auth failure.
- `Connection error` is an unreachable server.
- `is not a valid model ID`, after `Using custom model id`, is a rejected identifier.
- `Unknown option` is a flag pi does not have.
- `pi: command not found`, or a binary that vanished, is an installation fault.
