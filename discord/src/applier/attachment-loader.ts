import { existsSync, statSync } from "node:fs";
import { resolve, basename } from "node:path";
import { AttachmentBuilder } from "discord.js";

interface LoadedAttachment {
    builder: any;
    path: string;
    name: string;
    size: number;
}

function splitPaths(raw: string): string[] {
    return raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

export function parseAttachFlag(raw: unknown): string[] {
    if (typeof raw !== "string" || !raw.trim()) return [];
    return splitPaths(raw);
}

export function loadAttachments(paths: string[]): LoadedAttachment[] {
    return paths.map((p) => {
        const abs = resolve(process.cwd(), p);
        if (!existsSync(abs)) throw new Error(`attachment not found: ${p}`);
        const st = statSync(abs);
        if (!st.isFile()) throw new Error(`attachment must be a file: ${p}`);
        const name = basename(abs);
        return { builder: new AttachmentBuilder(abs, { name }), path: abs, name, size: st.size };
    });
}

export function attachmentSummary(loaded: LoadedAttachment[]): { count: number; totalBytes: number; names: string[] } {
    return {
        count: loaded.length,
        totalBytes: loaded.reduce((sum, a) => sum + a.size, 0),
        names: loaded.map((a) => a.name),
    };
}
