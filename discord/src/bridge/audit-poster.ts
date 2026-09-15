import type { AuditPayload } from "../types/audit-types.ts";
import type { EmbedTone, BrandConfig } from "../types/preset-types.ts";
import { brandPayload } from "./embed-brander.ts";

interface AuditPostOptions {
    tone?: EmbedTone;
    brand?: BrandConfig | null;
}

export async function auditPost(bridge: any, payload: AuditPayload, opts: AuditPostOptions = {}) {
    if (!bridge.config.auditChannelId) return { posted: false, reason: "no-audit-channel" };
    const brand = opts.brand === undefined ? bridge.config.brand : opts.brand;
    const tone = opts.tone ?? "default";
    const branded = brandPayload(payload, brand, tone);
    try {
        const client = await bridge.getClient();
        const ch = await client.channels.fetch(bridge.config.auditChannelId);
        if (!ch || !ch.isTextBased?.()) {
            return { posted: false, reason: "channel-not-text" };
        }
        await ch.send(branded);
        return { posted: true };
    } catch (err: any) {
        return { posted: false, reason: err?.message ?? String(err) };
    }
}
