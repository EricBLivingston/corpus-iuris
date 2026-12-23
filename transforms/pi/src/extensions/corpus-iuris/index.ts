// The one route by which Corpus Iuris enters a pi process, parent or child.

import { homedir } from "node:os";
import { join } from "node:path";
import {
    getAgentDir,
    ProjectTrustStore,
    type ExtensionAPI,
    type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { failureReport, loadCanon, parseSwitch, type Canon, type Trust } from "./canon.ts";
import { importDiscoverAgents, registerSubagent } from "./subagent.ts";

// A saved grant for exactly `root`: `isProjectTrusted()` alone is true where pi found nothing to ask about.
function savedTrust(ctx: ExtensionContext, root: string): Trust {
    try {
        const entry = new ProjectTrustStore(getAgentDir()).getEntry(root);
        if (entry === null || entry.path !== root) return "undetermined";
        if (!entry.decision) return "untrusted";
        return ctx.isProjectTrusted() ? "trusted" : "undetermined";
    } catch {
        return "undetermined";
    }
}

export default async function corpusIuris(pi: ExtensionAPI): Promise<void> {
    const mode = parseSwitch(process.env.CORPUS_IURIS);
    await registerSubagent(pi);
    if (mode === "off") return;

    const discoverAgents = await importDiscoverAgents();
    let canon: Canon | null = null;

    pi.on("session_start", (_event, ctx) => {
        canon = loadCanon({
            agentDir: getAgentDir(),
            cwd: ctx.cwd,
            home: homedir(),
            trust: (root) => savedTrust(ctx, root),
        });
        if (canon.status !== "failed") return;
        const warning = `Corpus Iuris was not loaded: ${canon.reason}.`;
        if (ctx.hasUI) ctx.ui.notify(warning, "error");
        else process.stderr.write(`${warning}\n`);
    });

    pi.on("resources_discover", () =>
        canon?.status === "loaded" ? { skillPaths: [join(getAgentDir(), "corpus", "skills")] } : undefined,
    );

    pi.on("before_agent_start", (event, ctx) => {
        if (canon === null) return;
        const { sections, selectedTools } = event.systemPromptOptions;
        if (canon.status === "failed") {
            const report = ctx.hasUI ? [canon.notice] : [failureReport(canon.reason), canon.notice];
            const text = report.filter((part) => part !== "").join("\n\n");
            if (text !== "") sections.corpus_iuris = text;
            return;
        }
        if (canon.text !== "") sections.corpus_iuris = canon.text;
        if (!selectedTools.includes("subagent")) return;
        const { agents } = discoverAgents(ctx.cwd, "user");
        if (agents.length > 0) {
            sections.subagents = agents.map((agent) => `${agent.name}: ${agent.description}`).join("\n");
        }
    });
}
