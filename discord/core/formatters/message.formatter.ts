import type { APIEmbed } from "discord.js";

const SUMMARY_PREVIEW = 60;
export const CONTENT_PREVIEW = 100;

export interface SendParts {
    content?: string | undefined;
    embed: APIEmbed | null;
    components: unknown;
    attachCount: number | null;
}

export function previewOf(content: string | undefined): string | null {
    if (!content) {
        return null;
    }
    const ellipsis = content.length > CONTENT_PREVIEW ? "…" : "";
    return `${content.slice(0, CONTENT_PREVIEW)}${ellipsis}`;
}

export function sendSuffix(parts: SendParts): string {
    const contentSuffix = parts.content ? `: "${parts.content.slice(0, SUMMARY_PREVIEW)}..."` : "";
    const embedSuffix = parts.embed ? " [+embed]" : "";
    const componentsSuffix = parts.components ? " [+components]" : "";
    const attachSuffix = parts.attachCount === null ? "" : ` [+${parts.attachCount} attach]`;
    return `${contentSuffix}${embedSuffix}${componentsSuffix}${attachSuffix}`;
}
