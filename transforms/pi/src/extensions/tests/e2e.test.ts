// Drives a real `pi` over the built export against an in-process mock model. Run from the export tree.

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
    cpSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    realpathSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, describe, test } from "node:test";

const EXPORT = resolve(import.meta.dirname, "../../../../..");
const PI_SOURCE = join(EXPORT, "transforms/pi/src");
const PROBE = "e2e-probe";

interface ChatMessage {
    role: string;
    content: string | { type: string; text?: string }[] | null;
}

interface Request {
    messages: ChatMessage[];
}

interface Run {
    code: number | null;
    stderr: string;
    parent: Request[];
    child: Request[];
}

let tmp = "";
let agentDir = "";
let home = "";
let project = "";
let server: Server;
let requests: Request[] = [];

function textOf(message: ChatMessage): string {
    if (typeof message.content === "string") return message.content;
    return (message.content ?? []).map((part) => part.text ?? "").join("");
}

const systemText = (request: Request): string =>
    request.messages
        .filter((message) => message.role === "system" || message.role === "developer")
        .map(textOf)
        .join("\n");

const isChild = (request: Request): boolean =>
    request.messages.some((message) => message.role === "user" && textOf(message).startsWith("Task: "));

const toolResults = (request: Request): string[] =>
    request.messages.filter((message) => message.role === "tool").map(textOf);

function count(haystack: string, needle: string): number {
    return haystack.split(needle).length - 1;
}

// Parent and child alike ask for one `subagent` dispatch, then answer. The child's tool list bars it.
function reply(request: Request): object[] {
    if (toolResults(request).length > 0) {
        return [{ delta: { role: "assistant", content: "done" } }, { delta: {}, finish_reason: "stop" }];
    }
    const call = { agent: PROBE, task: "answer" };
    const toolCall = { index: 0, id: "call_1", type: "function", function: { name: "subagent", arguments: JSON.stringify(call) } };
    return [{ delta: { role: "assistant", tool_calls: [toolCall] } }, { delta: {}, finish_reason: "tool_calls" }];
}

function mockModel(): Server {
    return createServer((incoming, response) => {
        const chunks: Buffer[] = [];
        incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
        incoming.on("end", () => {
            const request = JSON.parse(Buffer.concat(chunks).toString("utf-8")) as Request;
            requests.push(request);
            response.writeHead(200, { "content-type": "text/event-stream" });
            for (const choice of reply(request)) {
                const chunk = { id: "mock", object: "chat.completion.chunk", created: 0, model: "mock-model" };
                response.write(`data: ${JSON.stringify({ ...chunk, choices: [{ index: 0, finish_reason: null, ...choice }] })}\n\n`);
            }
            response.end("data: [DONE]\n\n");
        });
    });
}

// The installed layout, assembled from the export.
function assemble(): void {
    const corpus = join(agentDir, "corpus");
    cpSync(join(PI_SOURCE, "extensions/corpus-iuris"), join(agentDir, "extensions/corpus-iuris"), { recursive: true });
    for (const directory of ["rules", "reference", "skills"]) {
        cpSync(join(EXPORT, directory), join(corpus, directory), { recursive: true });
    }
    cpSync(join(PI_SOURCE, "skills"), join(corpus, "skills"), { recursive: true });
    cpSync(join(PI_SOURCE, "instance-example.md"), join(corpus, "rules/instance.md"));
    cpSync(join(PI_SOURCE, "agents"), join(agentDir, "agents"), { recursive: true });
    writeFileSync(
        join(agentDir, "agents", `${PROBE}.md`),
        `---\nname: ${PROBE}\ndescription: Answers the end-to-end test.\ntools: read, mcp__none\n---\nAnswer.\n`,
    );
}

function ruleFiles(): string[] {
    return readdirSync(join(EXPORT, "rules"), { recursive: true, encoding: "utf-8" }).filter((name) => name.endsWith(".md"));
}

// The doctrine the installed loader yields for a project without canon of its own.
async function expectedCanon(): Promise<string> {
    const installed = join(agentDir, "extensions/corpus-iuris/canon.ts");
    const { loadCanon } = (await import(installed)) as typeof import("../corpus-iuris/canon.ts");
    const canon = loadCanon({ agentDir, cwd: project, home, trust: () => "undetermined" });
    assert.ok(canon.status === "loaded" && canon.text !== "", JSON.stringify(canon));
    return canon.text;
}

function writeCanon(extra: string): void {
    const imports = [...ruleFiles().sort(), "instance.md"].map((name) => `@import corpus/rules/${name}\n`);
    writeFileSync(join(agentDir, "canon.md"), imports.join("") + extra);
}

function runPi(cwd: string, corpusIuris?: string, flags: string[] = []): Promise<Run> {
    requests = [];
    const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, PI_CODING_AGENT_DIR: agentDir, PI_OFFLINE: "1" };
    delete env.CORPUS_IURIS;
    if (corpusIuris !== undefined) env.CORPUS_IURIS = corpusIuris;
    const args = ["-p", "--no-session", "--model", "mock/mock-model", ...flags, "dispatch"];

    return new Promise((done, failed) => {
        const child = spawn("pi", args, { cwd, env, stdio: ["ignore", "ignore", "pipe"], timeout: 60_000 });
        let stderr = "";
        child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString("utf-8")));
        child.on("error", failed);
        child.on("close", (code) =>
            done({ code, stderr, parent: requests.filter((r) => !isChild(r)), child: requests.filter(isChild) }),
        );
    });
}

function assertDispatched(run: Run): void {
    assert.equal(run.code, 0, run.stderr);
    assert.equal(run.parent.length, 2, run.stderr);
    assert.equal(run.child.length, 2, run.stderr);
    assert.deepEqual(toolResults(run.parent[1]!), ["done"]);
    const refusal = toolResults(run.child[1]!).join("\n");
    assert.match(refusal, /subagent.*not found|not found.*subagent/i);
}

before(async () => {
    assert.ok(existsSync(join(PI_SOURCE, "agents")), `no built export at ${EXPORT}: run \`make all\``);
    tmp = realpathSync(mkdtempSync(join(tmpdir(), "pi-e2e-")));
    agentDir = join(tmp, "agent");
    home = join(tmp, "home");
    project = join(tmp, "project");
    for (const directory of [agentDir, home, join(project, ".git")]) mkdirSync(directory, { recursive: true });
    assemble();

    server = mockModel();
    await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
    const address = server.address();
    assert.ok(address !== null && typeof address === "object");
    const mock = {
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        api: "openai-completions",
        apiKey: "mock",
        models: [{ id: "mock-model" }],
    };
    writeFileSync(join(agentDir, "models.json"), JSON.stringify({ providers: { mock } }));
});

after(() => {
    server.close();
    rmSync(tmp, { recursive: true, force: true });
});

describe("pi with the built export", () => {
    test("canon once and the roster in the parent, canon once in the child", async () => {
        writeCanon("");

        assert.ok(ruleFiles().length > 0, "the export holds no rules");
        const section = `<corpus_iuris>\n${await expectedCanon()}\n</corpus_iuris>`;

        const run = await runPi(project);

        assertDispatched(run);
        for (const request of [...run.parent, ...run.child]) {
            const system = systemText(request);
            assert.equal(count(system, "<corpus_iuris>"), 1);
            assert.equal(count(system, section), 1);
        }
        for (const request of run.parent) {
            const system = systemText(request);
            assert.equal(count(system, "<subagents>"), 1);
            const roster = system.slice(system.indexOf("<subagents>"), system.indexOf("</subagents>"));
            for (const file of readdirSync(join(agentDir, "agents"))) {
                const name = /^name:\s*["']?([^"'\n]+)/m.exec(readFileSync(join(agentDir, "agents", file), "utf-8"))?.[1];
                assert.ok(name !== undefined && roster.includes(`\n${name.trim()}: `), file);
            }
            for (const skill of readdirSync(join(agentDir, "corpus/skills"))) {
                const path = join(agentDir, "corpus/skills", skill, "SKILL.md");
                if (/^disable-model-invocation:\s*true/m.test(readFileSync(path, "utf-8"))) continue;
                assert.ok(system.includes(path), skill);
            }
        }
    });

    test("off: no canon, roster or corpus skills in either, dispatch intact", async () => {
        writeCanon("");

        const run = await runPi(project, "off");

        assertDispatched(run);
        for (const request of [...run.parent, ...run.child]) {
            const system = systemText(request);
            assert.ok(!system.includes("<corpus_iuris>"));
            assert.ok(!system.includes("<subagents>"));
            assert.ok(!system.includes(join(agentDir, "corpus")));
        }
    });

    test("a missing import injects nothing and says so", async () => {
        writeCanon("@import corpus/rules/e2e-absent.md\n");

        const run = await runPi(project);

        assertDispatched(run);
        assert.match(run.stderr, /Corpus Iuris was not loaded: missing import target/);
        for (const request of [...run.parent, ...run.child]) {
            const system = systemText(request);
            assert.equal(count(system, "<corpus_iuris>"), 1);
            assert.match(system, /<corpus_iuris>\n# Corpus Iuris status\n\n/);
            assert.ok(!system.includes("# Global Corpus Iuris Canon"));
            assert.ok(!system.includes("<subagents>"));
            assert.ok(!system.includes(join(agentDir, "corpus")));
        }
    });

    test("project canon needs a saved grant for its root", async () => {
        writeCanon("");
        const granted = join(tmp, "granted");
        mkdirSync(join(granted, ".git"), { recursive: true });
        mkdirSync(join(granted, ".pi"));
        writeFileSync(join(granted, ".pi/canon.md"), "e2e project provision\n");
        const trust = join(agentDir, "trust.json");

        // A grant on the parent directory is not a grant for the root.
        for (const saved of [{}, { [tmp]: true }]) {
            writeFileSync(trust, JSON.stringify(saved));
            const system = systemText((await runPi(granted)).parent[0]!);
            assert.ok(system.includes("# Project canon status"));
            assert.ok(!system.includes("e2e project provision"));
        }

        writeFileSync(trust, JSON.stringify({ [granted]: true }));
        const run = await runPi(granted);
        for (const request of [...run.parent, ...run.child]) {
            assert.equal(count(systemText(request), "e2e project provision"), 1);
        }
        assert.ok(run.child.length > 0);

        // The saved grant does not override a session that refuses trust.
        const refused = systemText((await runPi(granted, undefined, ["--no-approve"])).parent[0]!);
        assert.ok(refused.includes("# Project canon status"));
        assert.ok(!refused.includes("e2e project provision"));
    });

    test("an invalid switch value stops pi before any request", async () => {
        const run = await runPi(project, "no");

        assert.notEqual(run.code, 0);
        assert.match(run.stderr, /CORPUS_IURIS/);
        assert.equal(requests.length, 0);
    });
});
