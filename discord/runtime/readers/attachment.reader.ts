import { existsSync, statSync } from "node:fs";
import { resolve, basename } from "node:path";
import { AttachmentBuilder } from "discord.js";
import { splitList } from "../../core/grammars/argument.grammar.ts";

interface LoadedAttachment {
    builder: AttachmentBuilder;
    path: string;
    name: string;
    size: number;
}

export function parseAttachFlag(raw: unknown): string[] {
    if (typeof raw !== "string" || !raw.trim()) {
        return [];
    }
    return splitList(raw);
}

function loadAttachment(p: string): LoadedAttachment {
    const abs = resolve(process.cwd(), p);
    if (!existsSync(abs)) {
        throw new Error(`attachment not found: ${p}`);
    }
    const st = statSync(abs);
    if (!st.isFile()) {
        throw new Error(`attachment must be a file: ${p}`);
    }
    const name = basename(abs);
    return { builder: new AttachmentBuilder(abs, { name }), path: abs, name, size: st.size };
}

export function loadAttachments(paths: string[]): LoadedAttachment[] {
    return paths.map(loadAttachment);
}

export function attachmentSummary(loaded: LoadedAttachment[]): { count: number; totalBytes: number; names: string[] } {
    return {
        count: loaded.length,
        totalBytes: loaded.reduce((sum, a) => sum + a.size, 0),
        names: loaded.map((a) => a.name),
    };
}
