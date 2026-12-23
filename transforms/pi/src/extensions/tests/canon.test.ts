import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { failureReport, loadCanon, MAX_CONTEXT_BYTES, parseSwitch } from "../corpus-iuris/canon.ts";
import type { Canon, Trust } from "../corpus-iuris/canon.ts";

let tmp = "";
let agentDir = "";
let home = "";
let project = "";

function write(path: string, content: string | Uint8Array): string {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    return path;
}

function load(cwd: string = project, trust: Trust = "trusted"): Canon {
    return loadCanon({ agentDir, cwd, home, trust: () => trust });
}

function text(canon: Canon): string {
    assert.equal(canon.status, "loaded", canon.status === "failed" ? canon.reason : "");
    return canon.status === "loaded" ? canon.text : "";
}

function failure(canon: Canon): { reason: string; notice: string } {
    assert.equal(canon.status, "failed");
    return canon.status === "failed" ? canon : { reason: "", notice: "" };
}

function count(haystack: string, needle: string): number {
    return haystack.split(needle).length - 1;
}

const agentFile = (path: string, content: string): string => write(join(agentDir, path), content);
const projectFile = (path: string, content: string): string => write(join(project, path), content);

beforeEach(() => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), "canon-test-")));
    agentDir = join(tmp, "agent");
    home = join(tmp, "home");
    project = join(tmp, "project");
    for (const directory of [agentDir, home, join(project, ".git")]) mkdirSync(directory, { recursive: true });
});

afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("switch", () => {
    test("unset and on are on, off is off", () => {
        assert.equal(parseSwitch(undefined), "on");
        assert.equal(parseSwitch("on"), "on");
        assert.equal(parseSwitch("off"), "off");
    });

    test("any other value throws", () => {
        for (const value of ["", "0", "OFF", "false"]) assert.throws(() => parseSwitch(value), /CORPUS_IURIS/);
    });
});

describe("global canon", () => {
    test("an absent or empty entrypoint is a no-op", () => {
        assert.equal(text(load()), "");
        agentFile("canon.md", "\n");
        assert.equal(text(load()), "");
    });

    test("the entrypoint controls admission and order", () => {
        agentFile("corpus/a.md", "admitted first\n");
        agentFile("corpus/b.md", "admitted second\n");
        agentFile("corpus/unreferenced.md", "must remain absent\n");
        agentFile("canon.md", "@import corpus/a.md\n@import corpus/b.md\n");

        const context = text(load());

        assert.ok(context.startsWith(`# Global Corpus Iuris Canon\n\nInjected from \`${join(agentDir, "canon.md")}\` by \``));
        assert.ok(context.indexOf("admitted first") < context.indexOf("admitted second"));
        assert.ok(!context.includes("must remain absent"));
        assert.ok(!context.includes("@import"));
    });

    test("nested imports expand, fenced and indented ones stay literal", () => {
        agentFile("corpus/nested/leaf.md", "expanded leaf\n");
        agentFile("corpus/body.md", "@import nested/leaf.md\n```md\n@import nested/leaf.md\n```\n    @import nested/leaf.md\n");
        agentFile("canon.md", "@import corpus/body.md\n");

        const context = text(load());

        assert.equal(count(context, "expanded leaf"), 1);
        assert.equal(count(context, "@import nested/leaf.md"), 2);
    });

    test("a fence closes only on its own marker, at least as long as its opening", () => {
        agentFile("corpus/leaf.md", "expanded leaf\n");
        agentFile("corpus/long.md", "````md\n```\n@import leaf.md\n````\n");
        agentFile("corpus/mixed.md", "```md\n~~~\n@import leaf.md\n```\n");
        agentFile("canon.md", "@import corpus/long.md\n@import corpus/mixed.md\n");

        const context = text(load());

        assert.ok(!context.includes("expanded leaf"), context);
        assert.equal(count(context, "@import leaf.md"), 2);
    });

    test("symlinks inside the corpus root are followed", () => {
        write(join(tmp, "elsewhere/linked.md"), "@import sibling.md\n");
        write(join(tmp, "elsewhere/shared/leaf.md"), "from a linked directory\n");
        agentFile("corpus/rules/sibling.md", "beside the link\n");
        symlinkSync(join(tmp, "elsewhere/linked.md"), join(agentDir, "corpus/rules/linked.md"));
        symlinkSync(join(tmp, "elsewhere/shared"), join(agentDir, "corpus/shared"));
        agentFile("canon.md", "@import corpus/rules/linked.md\n@import corpus/shared/leaf.md\n");

        const context = text(load());

        assert.ok(context.includes("beside the link"));
        assert.ok(context.includes("from a linked directory"));
    });

    test("parent segments cannot escape through a symlinked directory", () => {
        write(join(tmp, "elsewhere/secret.md"), "must never load\n");
        mkdirSync(join(tmp, "elsewhere/shared"));
        mkdirSync(join(agentDir, "corpus"));
        symlinkSync(join(tmp, "elsewhere/shared"), join(agentDir, "corpus/shared"));
        agentFile("canon.md", "@import corpus/shared/../secret.md\n");

        assert.match(failure(load()).reason, /missing import target/);
    });

    test("a symlinked corpus directory is the corpus root, under either spelling", () => {
        write(join(tmp, "real-corpus/rules/a.md"), "admitted doctrine\n");
        symlinkSync(join(tmp, "real-corpus"), join(agentDir, "corpus"));
        const linked = join(tmp, "linked-agent");
        symlinkSync(agentDir, linked);

        for (const canon of ["@import corpus/rules/a.md\n", "@import ../real-corpus/rules/a.md\n"]) {
            agentFile("canon.md", canon);
            for (const directory of [agentDir, linked]) {
                const loaded = loadCanon({ agentDir: directory, cwd: project, home, trust: () => "trusted" });
                assert.ok(text(loaded).includes("admitted doctrine"));
            }
        }
    });

    const rejections: [string, string, Record<string, string | Uint8Array>, RegExp][] = [
        ["missing target", "@import corpus/missing.md\n", {}, /missing import target/],
        ["cycle", "@import corpus/a.md\n", { "a.md": "@import b.md\n", "b.md": "@import a.md\n" }, /import cycle/],
        ["escape", "@import corpus/a.md\n", { "a.md": "@import ../outside.md\n", "../outside.md": "outside\n" }, /escapes/],
        ["escape from the entrypoint", "@import ../secret.md\n", { "../../secret.md": "secret\n" }, /escapes/],
        ["absolute target", "@import /absolute.md\n", {}, /absolute import target/],
        ["quoted target", '@import "corpus/a.md"\n', { "a.md": "a\n" }, /malformed import target/],
        ["no target", "@import\n", {}, /malformed import directive/],
        ["directory target", "@import corpus/d\n", { "d/a.md": "a\n" }, /not a file/],
        ["non-UTF-8 target", "@import corpus/a.md\n", { "a.md": new Uint8Array([0xff, 0xfe, 0xfd]) }, /not UTF-8/],
    ];
    for (const [name, canon, files, message] of rejections) {
        test(`fails the whole canon on ${name}`, () => {
            mkdirSync(join(agentDir, "corpus"));
            for (const [path, content] of Object.entries(files)) write(join(agentDir, "corpus", path), content);
            agentFile("canon.md", canon);

            assert.match(failure(load()).reason, message);
        });
    }

    test("fails on a missing corpus directory", () => {
        agentFile("canon.md", "@import corpus/a.md\n");

        assert.match(failure(load()).reason, /corpus directory not found/);
    });

    test("admits imports sixteen deep and no deeper", () => {
        const chain = (length: number): void => {
            for (let i = 1; i < length; i++) agentFile(`corpus/${i}.md`, `@import ${i + 1}.md\n`);
            agentFile(`corpus/${length}.md`, "deepest\n");
        };
        agentFile("canon.md", "@import corpus/1.md\n");

        chain(16);
        assert.ok(text(load()).includes("deepest"));
        chain(17);
        assert.match(failure(load()).reason, /maximum import depth/);
    });

    test("the budget admits an exact fit and rejects one byte more", () => {
        mkdirSync(join(agentDir, "corpus"));
        agentFile("canon.md", "G");
        const overhead = Buffer.byteLength(text(load())) - 1;

        agentFile("canon.md", "G".repeat(MAX_CONTEXT_BYTES - overhead));
        assert.equal(Buffer.byteLength(text(load())), MAX_CONTEXT_BYTES);
        agentFile("canon.md", "G".repeat(MAX_CONTEXT_BYTES - overhead + 1));
        assert.match(failure(load()).reason, /expanded canon/);
    });

    test("the failure report names the reason", () => {
        assert.match(failureReport("boom"), /was not loaded: boom\..*first user-facing reply/s);
    });
});

describe("project canon", () => {
    beforeEach(() => {
        agentFile("corpus/global.md", "global provision\n");
        agentFile("canon.md", "@import corpus/global.md\n");
    });

    const piCanon = (): void => {
        projectFile(".pi/corpus/p.md", "pi provision\n");
        projectFile(".pi/canon.md", "@import corpus/p.md\n");
    };
    const claudeRules = (): void => {
        projectFile(".claude/rules/a.md", "claude rule a.md\n");
        projectFile(".claude/rules/b.md", "claude rule b\n");
        projectFile(".claude/rules/a/z.md", "claude rule a/z\n");
        projectFile(".claude/rules/Z.md", "claude rule Z\n");
        projectFile(".claude/rules/notes.txt", "not a rule\n");
    };

    function assertNotice(context: string, reason: string): void {
        assert.ok(context.startsWith("# Project canon status\n\n"), context);
        assert.equal(count(context, "# Project canon status"), 1);
        assert.ok(context.includes(reason), context);
        assert.ok(context.includes("first user-facing reply"));
    }

    test("neither source: none, silently, and trust is not asked", () => {
        const loaded = loadCanon({
            agentDir,
            cwd: project,
            home,
            trust: () => assert.fail("trust asked for a project without canon"),
        });

        assert.ok(!text(loaded).includes("Project"));
    });

    test(".pi/ only, found from a nested session directory, after global", () => {
        piCanon();
        mkdirSync(join(project, "src/module"), { recursive: true });
        const roots: string[] = [];

        const context = text(
            loadCanon({
                agentDir,
                cwd: join(project, "src/module"),
                home,
                trust: (root) => {
                    roots.push(root);
                    return "trusted";
                },
            }),
        );

        assert.deepEqual(roots, [project]);
        assert.ok(context.indexOf("global provision") < context.indexOf("# Project Corpus Iuris Canon"));
        assert.equal(count(context, "pi provision"), 1);
        assert.ok(!context.includes("Project canon status"));
    });

    test("a linked worktree is its own root", () => {
        rmSync(join(project, ".git"), { recursive: true });
        projectFile(".git", `gitdir: ${join(tmp, "primary/.git/worktrees/project")}\n`);
        piCanon();

        const loaded = loadCanon({ agentDir, cwd: project, home, trust: (root) => (root === project ? "trusted" : "untrusted") });

        assert.ok(text(loaded).includes("pi provision"));
    });

    test("without .git the session directory is the root", () => {
        const bare = join(tmp, "bare");
        write(join(bare, ".pi/canon.md"), "bare provision\n");

        assert.ok(text(load(bare)).includes("bare provision"));
    });

    test(".claude/ only: every rule file in byte order of relative path, symlinks followed", () => {
        claudeRules();
        write(join(tmp, "elsewhere/linked.md"), "claude rule linked\n");
        symlinkSync(join(tmp, "elsewhere/linked.md"), join(project, ".claude/rules/linked.md"));
        mkdirSync(join(project, ".pi"));

        const context = text(load());
        const order = ["rule Z", "rule a.md", "rule a/z", "rule b", "rule linked"].map((rule) => context.indexOf(`claude ${rule}`));

        assert.ok(order.every((position) => position >= 0), context);
        assert.deepEqual(order, [...order].sort((left, right) => left - right));
        assert.ok(!context.includes("not a rule"));
    });

    test(".claude/ only: a directory linking to itself is walked once", () => {
        claudeRules();
        symlinkSync(".", join(project, ".claude/rules/self"));

        const context = text(load());

        assert.equal(count(context, "claude rule b"), 1);
        assert.ok(!context.includes("Project canon status"), context);
    });

    test("an unresolvable home without .claude/ rules is silent", () => {
        const context = text(loadCanon({ agentDir, cwd: project, home: join(tmp, "gone"), trust: () => "trusted" }));

        assert.ok(!context.includes("Project"), context);
    });

    test("both: .pi/ alone, never merged", () => {
        piCanon();
        claudeRules();

        const context = text(load());

        assert.ok(context.includes("pi provision"));
        assert.ok(!context.includes("claude rule"));
    });

    test("an empty .pi/canon.md yields none and turns the fallback off", () => {
        projectFile(".pi/canon.md", "\n");
        claudeRules();

        for (const trust of ["trusted", "untrusted"] as const) {
            const context = text(load(project, trust));
            assert.ok(!context.includes("claude rule"));
            assert.ok(!context.includes("Project"));
        }
    });

    test("an import into an absent .claude/ is skipped", () => {
        projectFile(".pi/canon.md", "before\n@import ../.claude/rules/a.md\nafter\n");

        assert.ok(text(load()).includes("before\nafter"));
    });

    test("a missing file inside an existing .claude/ fails", () => {
        projectFile(".pi/canon.md", "@import ../.claude/rules/absent.md\n");
        mkdirSync(join(project, ".claude"));

        assert.match(failure(load()).reason, /missing import target/);
    });

    test(".pi/canon.md may import from .claude/", () => {
        claudeRules();
        projectFile(".pi/canon.md", "@import ../.claude/rules/b.md\n");

        const context = text(load());

        assert.ok(context.includes("claude rule b"));
        assert.ok(!context.includes("claude rule Z"));
    });

    test("rules reached without an entrypoint are contained to .claude/", () => {
        projectFile(".pi/leaf.md", "outside .claude\n");
        projectFile(".claude/rules/a.md", "@import ../../.pi/leaf.md\n");

        assert.match(failure(load()).reason, /escapes/);

        projectFile(".claude/reference/leaf.md", "inside .claude\n");
        projectFile(".claude/rules/a.md", "@import ../reference/leaf.md\n");
        assert.ok(text(load()).includes("inside .claude"));
    });

    test("a root at home gets no .claude/ fallback, but keeps .pi/canon.md", () => {
        claudeRules();
        const atHome = (): string => text(loadCanon({ agentDir, cwd: project, home: project, trust: () => "trusted" }));

        assert.ok(!atHome().includes("claude rule"));
        piCanon();
        assert.ok(atHome().includes("pi provision"));
    });

    test("a withheld project keeps global canon and names the omission and /trust", () => {
        projectFile(".pi/canon.md", "@import\nnever disclose this project text\n");

        for (const [trust, reason] of [
            ["untrusted", "saved as untrusted"],
            ["undetermined", "saved trust for this project could not be established"],
        ] as const) {
            const context = text(load(project, trust));
            assertNotice(context, reason);
            assert.ok(context.includes(`run \`/trust\` in \`${project}\`, then restart pi`), context);
            assert.ok(context.includes("global provision"));
            assert.ok(!context.includes("never disclose"));
        }
    });

    test("the notice is delivered with an empty global canon", () => {
        piCanon();
        agentFile("canon.md", "\n");

        const context = text(load(project, "untrusted"));

        assertNotice(context, "saved as untrusted");
        assert.ok(!context.includes("provision"));
    });

    test("a session directory that cannot be resolved is discovery uncertainty", () => {
        const context = text(load(join(tmp, "gone")));

        assertNotice(context, "could not determine whether project canon exists");
        assert.ok(context.includes("global provision"));
    });

    test("the notice sits outside the budget, which global and project share", () => {
        piCanon();
        agentFile("canon.md", "G");
        const overhead = Buffer.byteLength(text(load(project, "untrusted")).split("# Global Corpus Iuris Canon")[1] ?? "");
        agentFile("canon.md", "G".repeat(MAX_CONTEXT_BYTES - overhead - "# Global Corpus Iuris Canon".length + 1));

        const context = text(load(project, "untrusted"));
        assertNotice(context, "saved as untrusted");
        assert.equal(Buffer.byteLength(context.slice(context.indexOf("# Global Corpus Iuris Canon"))), MAX_CONTEXT_BYTES);

        const rejected = failure(load());
        assert.match(rejected.reason, /expanded canon/);
        assertNotice(rejected.notice, "expanded doctrine exceeded the context limit");
    });

    const rejected: [string, () => void][] = [
        [
            "a redirected .pi/ directory",
            () => {
                write(join(tmp, "other/canon.md"), "external inert fixture\n");
                renameSync(join(project, ".pi"), join(project, "old"));
                symlinkSync(join(tmp, "other"), join(project, ".pi"));
            },
        ],
        [
            "an entrypoint linked outside",
            () => {
                const outside = write(join(tmp, "other/canon.md"), "external inert fixture\n");
                unlinkSync(join(project, ".pi/canon.md"));
                symlinkSync(outside, join(project, ".pi/canon.md"));
            },
        ],
        [
            "a dangling entrypoint",
            () => {
                unlinkSync(join(project, ".pi/canon.md"));
                symlinkSync(join(tmp, "nowhere.md"), join(project, ".pi/canon.md"));
                claudeRules();
            },
        ],
        [
            "an import outside both project directories",
            () => {
                write(join(tmp, "other/canon.md"), "external inert fixture\n");
                projectFile(".pi/canon.md", "@import ../../other/canon.md\n");
            },
        ],
        [
            "a malformed import, without falling back",
            () => {
                projectFile(".pi/canon.md", "@import\n");
                claudeRules();
            },
        ],
        ["a broken global canon", () => agentFile("canon.md", "@import corpus/missing.md\n")],
    ];
    for (const [name, breakIt] of rejected) {
        test(`${name} fails whole, with the project status`, () => {
            piCanon();
            breakIt();

            assertNotice(failure(load()).notice, "canon could not be loaded");
        });
    }

    test("a symlinked import is followed", () => {
        const outside = write(join(tmp, "other/linked.md"), "linked provision\n");
        mkdirSync(join(project, ".pi"));
        symlinkSync(outside, join(project, ".pi/linked.md"));
        projectFile(".pi/canon.md", "@import linked.md\n");

        assert.ok(text(load()).includes("linked provision"));
    });
});
