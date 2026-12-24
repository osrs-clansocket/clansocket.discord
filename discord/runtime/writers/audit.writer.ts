import type { AuditPayload } from "../../core/types/audit.types.ts";
import type { Bridge } from "../../core/types/bridge.types.ts";
import type { EmbedTone, BrandConfig } from "../../core/types/brand.types.ts";
import { brandPayload } from "../../core/generators/embed.generator.ts";

interface AuditPostOptions {
    tone?: EmbedTone;
    brand?: BrandConfig | null;
}

export interface AuditPostResult {
    posted: boolean;
    reason?: string;
}

async function send(bridge: Bridge, channelId: string, payload: AuditPayload): Promise<AuditPostResult> {
    const client = await bridge.getClient();
    const ch = await client.channels.fetch(channelId);
    if (!ch?.isSendable()) {
        return { posted: false, reason: "channel-not-text" };
    }
    await ch.send(payload);
    return { posted: true };
}

export async function auditPost(
    bridge: Bridge,
    payload: AuditPayload,
    opts: AuditPostOptions = {},
): Promise<AuditPostResult> {
    const channelId = bridge.config.auditChannelId;
    if (!channelId) {
        return { posted: false, reason: "no-audit-channel" };
    }
    const brand = opts.brand === undefined ? bridge.config.brand : opts.brand;
    try {
        return await send(bridge, channelId, brandPayload(payload, brand, opts.tone ?? "default"));
    } catch (err) {
        return { posted: false, reason: err instanceof Error ? err.message : String(err) };
    }
}
