// Expands the admitted Corpus Iuris canon. Imports nothing from pi.

import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import type { Stats } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const MAX_CONTEXT_BYTES = 64_000;
const MAX_IMPORT_DEPTH = 16;
const LOADER_PATH = fileURLToPath(import.meta.url);

export type Switch = "on" | "off";

export type Trust = "trusted" | "untrusted" | "undetermined";

export interface Session {
    agentDir: string;
    cwd: string;
    home: string;
    /** The saved trust decision for a project root. Asked only where the project has canon. */
    trust: (root: string) => Trust;
}

/** `notice` is the project canon status owed to the model, empty where nothing was omitted. */
export type Canon =
    | { status: "loaded"; text: string }
    | { status: "failed"; reason: string; notice: string };

type ProjectSource =
    | { kind: "none" }
    | { kind: "uncertain" }
    | { kind: "entrypoint"; root: string }
    | { kind: "rules"; root: string; files: string[] };

interface Containment {
    /** An import must lie inside one of these, by its own path rather than its symlink target's. */
    roots: string[];
    /** Imports beneath these are dropped: the directory does not exist. */
    absent: string[];
}

interface Fence {
    marker: string;
    length: number;
    trailing: string;
}

class CanonError extends Error {}

class CanonBudgetError extends CanonError {}

export function parseSwitch(value: string | undefined): Switch {
    if (value === undefined || value === "on") return "on";
    if (value === "off") return "off";
    throw new Error(`CORPUS_IURIS must be unset, \`on\` or \`off\`, not \`${value}\``);
}

function errorCode(error: unknown): string {
    return error instanceof Error && "code" in error ? String(error.code) : "";
}

function isInside(path: string, root: string): boolean {
    const rest = relative(root, path);
    return rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}

function readUtf8(path: string, what: string): string {
    let bytes: Buffer;
    try {
        if (!statSync(path).isFile()) throw new CanonError(`${what} is not a file`);
        bytes = readFileSync(path);
    } catch (error) {
        if (error instanceof CanonError) throw error;
        throw new CanonError(`unreadable ${what}`);
    }
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
        throw new CanonError(`${what} is not UTF-8`);
    }
}

function parseImportTarget(line: string): string | null {
    if (line.startsWith("    ") || line.startsWith("\t")) return null;

    const stripped = line.trim();
    const parts = stripped.split(/\s+/);
    if (parts[0] !== "@import") return null;
    const target = parts[1];
    if (parts.length !== 2 || target === undefined) throw new CanonError(`malformed import directive \`${stripped}\``);
    if (/^['"]|['"]$/.test(target)) throw new CanonError(`malformed import target \`${target}\``);
    if (isAbsolute(target)) throw new CanonError(`absolute import target \`${target}\``);
    return target;
}

function fenceMarker(line: string): Fence | null {
    const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line.replace(/[\r\n]+$/, ""));
    const run = match?.[1];
    if (run === undefined) return null;
    return { marker: run.charAt(0), length: run.length, trailing: match?.[2] ?? "" };
}

function closesFence(candidate: Fence | null, active: Fence): boolean {
    return (
        candidate !== null &&
        candidate.marker === active.marker &&
        candidate.length >= active.length &&
        candidate.trailing.trim() === ""
    );
}

/** Reads and expands one import. `importPath` is normalized and is opened as normalized. */
function expandImport(
    importPath: string,
    target: string,
    stack: string[],
    depth: number,
    containment: Containment,
): string {
    if (!containment.roots.some((root) => isInside(importPath, root))) {
        throw new CanonError(`import target escapes the corpus root: \`${target}\``);
    }
    let resolved: string;
    try {
        resolved = realpathSync(importPath);
    } catch (error) {
        const kind = errorCode(error) === "ENOENT" ? "missing" : "invalid";
        throw new CanonError(`${kind} import target \`${target}\``);
    }
    if (stack.includes(resolved)) {
        const cycle = [...stack.slice(stack.indexOf(resolved)), resolved].map((item) => basename(item));
        throw new CanonError(`import cycle: ${cycle.join(" -> ")}`);
    }
    const text = readUtf8(resolved, `import target \`${target}\``);
    return expandImports(text, importPath, [...stack, resolved], depth, containment);
}

/** Expands `text`, the content of `path`, which sits `depth` imports below its entrypoint. */
function expandImports(
    text: string,
    path: string,
    stack: string[],
    depth: number,
    containment: Containment,
): string {
    const expanded: string[] = [];
    let fence: Fence | null = null;

    for (const line of text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g) ?? []) {
        const marker = fenceMarker(line);
        if (fence !== null) {
            expanded.push(line);
            if (closesFence(marker, fence)) fence = null;
            continue;
        }
        if (marker !== null) {
            fence = marker;
            expanded.push(line);
            continue;
        }
        const target = parseImportTarget(line);
        if (target === null) {
            expanded.push(line);
            continue;
        }
        if (depth >= MAX_IMPORT_DEPTH) throw new CanonError(`maximum import depth exceeded at \`${target}\``);

        const importPath = resolve(dirname(path), target);
        if (containment.absent.some((root) => isInside(importPath, root))) continue;
        expanded.push(expandImport(importPath, target, stack, depth + 1, containment));
    }
    return expanded.join("");
}

function withProvenance(source: string, expanded: string): string {
    return expanded === "" ? "" : `Injected from \`${source}\` by \`${LOADER_PATH}\`.\n\n${expanded}`;
}

/** Every spelling of a directory: as configured, under a resolved parent, and fully resolved. */
function spellings(directory: string): string[] {
    const lexical = resolve(directory);
    return [lexical, join(realpathSync(dirname(lexical)), basename(lexical)), realpathSync(lexical)];
}

function loadGlobal(agentDir: string): string {
    const canonPath = join(agentDir, "canon.md");
    let resolved: string;
    try {
        resolved = realpathSync(canonPath);
    } catch (error) {
        if (errorCode(error) === "ENOENT") return "";
        throw new CanonError(`cannot resolve canon entrypoint \`${canonPath}\``);
    }
    const text = readUtf8(resolved, "canon entrypoint");
    if (text.trim() === "") return "";

    const corpus = join(agentDir, "corpus");
    let roots: string[];
    try {
        if (!statSync(corpus).isDirectory()) throw new CanonError(`corpus root is not a directory: \`${corpus}\``);
        roots = spellings(corpus);
    } catch (error) {
        if (error instanceof CanonError) throw error;
        const problem = errorCode(error) === "ENOENT" ? "corpus directory not found at" : "cannot resolve corpus directory";
        throw new CanonError(`${problem} \`${corpus}\``);
    }
    const expanded = expandImports(text, resolved, [resolved], 0, { roots, absent: [] });
    return withProvenance(resolved, expanded.trim());
}

/** The project's `.claude/`, which both project sources may import from. */
function claudeContainment(root: string): Containment {
    const claude = join(root, ".claude");
    try {
        return { roots: spellings(claude), absent: [] };
    } catch (error) {
        if (errorCode(error) === "ENOENT") return { roots: [claude], absent: [claude] };
        throw new CanonError("cannot resolve the project's `.claude` directory");
    }
}

function loadProjectEntrypoint(root: string): string {
    const directory = join(root, ".pi");
    let resolvedDirectory: string;
    let resolved: string;
    try {
        resolvedDirectory = realpathSync(directory);
    } catch {
        throw new CanonError("cannot resolve project corpus directory");
    }
    if (resolvedDirectory !== directory) throw new CanonError("project corpus directory was redirected");
    try {
        resolved = realpathSync(join(directory, "canon.md"));
    } catch (error) {
        if (errorCode(error) === "ENOENT") throw new CanonError("project canon entrypoint is missing");
        throw new CanonError("cannot resolve project canon entrypoint");
    }
    if (!isInside(resolved, directory)) throw new CanonError("project canon entrypoint escapes the corpus root");

    const text = readUtf8(resolved, "canon entrypoint");
    if (text.trim() === "") return "";
    const claude = claudeContainment(root);
    const containment = { roots: [directory, ...claude.roots], absent: claude.absent };
    return withProvenance(resolved, expandImports(text, resolved, [resolved], 0, containment).trim());
}

function loadProjectRules(root: string, files: string[]): string {
    const rules = join(root, ".claude", "rules");
    const containment = claudeContainment(root);
    const expanded = files
        .map((file) => expandImport(join(rules, file), file, [], 0, containment).trim())
        .filter((text) => text !== "");
    return withProvenance(rules, expanded.join("\n\n"));
}

/** The nearest ancestor holding `.git`, else the session directory itself. */
function projectRoot(cwd: string): string {
    for (let candidate = cwd; ; candidate = dirname(candidate)) {
        try {
            statSync(join(candidate, ".git"));
            return candidate;
        } catch (error) {
            if (errorCode(error) !== "ENOENT") throw error;
        }
        if (dirname(candidate) === candidate) return cwd;
    }
}

/** `*.md` files beneath `directory`, symlinks followed, as paths relative to it. */
function markdownFiles(directory: string, prefix: string, ancestors: string[]): string[] {
    const resolved = realpathSync(directory);
    if (ancestors.includes(resolved)) return [];

    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        const relativePath = prefix === "" ? name : `${prefix}/${name}`;
        let stats: Stats | null = null;
        try {
            stats = statSync(path);
        } catch (error) {
            // A dangling `*.md` link is still a rule file; loading it reports it missing.
            if (errorCode(error) !== "ENOENT") throw error;
        }
        if (stats?.isDirectory()) return markdownFiles(path, relativePath, [...ancestors, resolved]);
        return name.endsWith(".md") ? [relativePath] : [];
    });
}

function findProject(cwd: string, home: string): ProjectSource {
    try {
        const root = projectRoot(realpathSync(cwd));
        const entrypoint = join(root, ".pi", "canon.md");
        try {
            // An empty entrypoint declares no project canon, and no fallback either.
            const empty = lstatSync(entrypoint).isFile() && readFileSync(entrypoint, "utf-8").trim() === "";
            return empty ? { kind: "none" } : { kind: "entrypoint", root };
        } catch (error) {
            const code = errorCode(error);
            // A file that exists and cannot be read is the loader's to report.
            if (code === "EACCES" && lstatSync(entrypoint).isFile()) return { kind: "entrypoint", root };
            if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
        }

        let files: string[];
        try {
            files = markdownFiles(join(root, ".claude", "rules"), "", []);
        } catch (error) {
            const code = errorCode(error);
            if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
            return { kind: "none" };
        }
        if (files.length === 0) return { kind: "none" };
        // `~/.claude/rules` is Claude Code's user level, not a project's.
        if (root === realpathSync(home)) return { kind: "none" };
        files.sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
        return { kind: "rules", root, files };
    } catch {
        return { kind: "uncertain" };
    }
}

function projectNotice(reason: string): string {
    return (
        "# Project canon status\n\n" +
        `Project canon is inactive because ${reason}. ` +
        "State this status and its reason in your first user-facing reply."
    );
}

/** The section a session without a UI receives in place of doctrine: nobody else would see the failure. */
export function failureReport(reason: string): string {
    return (
        "# Corpus Iuris status\n\n" +
        `Corpus Iuris was not loaded: ${reason}. ` +
        "State this status and its reason in your first user-facing reply."
    );
}

export function loadCanon(session: Session): Canon {
    const project = findProject(session.cwd, session.home);
    let omission = "";
    let admitted: Extract<ProjectSource, { root: string }> | null = null;
    if (project.kind === "uncertain") {
        omission = "the loader could not determine whether project canon exists";
    } else if (project.kind !== "none") {
        const trust = session.trust(project.root);
        if (trust === "trusted") {
            admitted = project;
        } else {
            const cause =
                trust === "untrusted"
                    ? "the project is saved as untrusted"
                    : "saved trust for this project could not be established";
            omission = `${cause} (run \`/trust\` in \`${project.root}\`, then restart pi)`;
        }
    }
    const notice = omission === "" ? "" : projectNotice(omission);

    try {
        const sections: string[] = [];
        const global = loadGlobal(session.agentDir);
        if (global !== "") sections.push(`# Global Corpus Iuris Canon\n\n${global}`);
        if (admitted !== null) {
            const context =
                admitted.kind === "entrypoint"
                    ? loadProjectEntrypoint(admitted.root)
                    : loadProjectRules(admitted.root, admitted.files);
            if (context !== "") sections.push(`# Project Corpus Iuris Canon\n\n${context}`);
        }
        const context = sections.join("\n\n");
        const bytes = Buffer.byteLength(context, "utf-8");
        if (bytes > MAX_CONTEXT_BYTES) {
            throw new CanonBudgetError(`expanded canon is ${bytes} bytes; limit is ${MAX_CONTEXT_BYTES}`);
        }
        return { status: "loaded", text: [notice, context].filter((part) => part !== "").join("\n\n") };
    } catch (error) {
        if (!(error instanceof CanonError)) throw error;
        if (admitted === null) return { status: "failed", reason: error.message, notice };
        const cause =
            error instanceof CanonBudgetError ? "expanded doctrine exceeded the context limit" : "canon could not be loaded";
        return { status: "failed", reason: error.message, notice: projectNotice(cause) };
    }
}
