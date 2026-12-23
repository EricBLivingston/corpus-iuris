// Loads pi's bundled subagent example from the running release, so `pi update` needs no edit here.

import { join } from "node:path";
import { getExamplesPath, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

export type DiscoverAgents = (cwd: string, scope: "user") => { agents: { name: string; description: string }[] };

// A release that moves a file or renames an export stops pi here, naming the path.
async function importExample<T>(file: string, name: string): Promise<T> {
    const path = join(getExamplesPath(), "extensions", "subagent", file);
    try {
        const exported = ((await import(path)) as Record<string, unknown>)[name];
        if (typeof exported !== "function") throw new Error(`it exports no \`${name}\` function`);
        return exported as T;
    } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        throw new Error(`cannot load pi's subagent example at ${path}: ${cause}`);
    }
}

export async function registerSubagent(pi: ExtensionAPI): Promise<void> {
    const register = await importExample<(api: ExtensionAPI) => void>("index.ts", "default");
    register(pi);
}

export function importDiscoverAgents(): Promise<DiscoverAgents> {
    return importExample<DiscoverAgents>("agents.ts", "discoverAgents");
}
