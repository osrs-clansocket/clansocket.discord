import type { Finding } from "../types/audit-findings-types.ts";
import { collectChannelHintMap } from "./audit-helpers.ts";

export function detectUnusedInvites(state: any): Finding[] {
    const unused = (state.invites ?? []).filter((i: any) => i.uses === 0);
    if (unused.length === 0) return [];
    const sample = unused
        .slice(0, 5)
        .map((i: any) => i.code)
        .join(", ");
    const suffix = unused.length > 5 ? ` ... +${unused.length - 5} more` : "";
    return [
        {
            severity: "info",
            check: "unused-invite",
            message: `invites with 0 uses (${unused.length}/${state.invites?.length ?? 0}): ${sample}${suffix}`,
        },
    ];
}

export function detectMissingAutomod(state: any): Finding[] {
    const findings: Finding[] = [];
    const types = new Set((state.automod ?? []).map((r: any) => r.triggerType));
    if (!types.has(1)) {
        findings.push({
            severity: "info",
            check: "missing-automod-keyword",
            message: "no automod KEYWORD filter rule — consider adding for slurs/spam patterns",
        });
    }
    if (!types.has(3)) {
        findings.push({
            severity: "info",
            check: "missing-automod-spam",
            message: "no automod SPAM filter rule (discord-native generic spam detection)",
        });
    }
    return findings;
}

export function detectFeedChannelsWithoutWebhook(state: any, config: any): Finding[] {
    const findings: Finding[] = [];
    const channelHints = collectChannelHintMap(config);
    for (const ch of state.channels) {
        const hint = channelHints.get(ch.id);
        if (!hint?.webhookExpected) continue;
        const hasWebhook = (state.webhooks ?? []).some((w: any) => w.channelId === ch.id);
        if (!hasWebhook) {
            findings.push({
                severity: "warning",
                check: "feed-channel-missing-webhook",
                message: `channel "${ch.name}" is marked webhookExpected but has no webhook attached`,
                entityId: ch.id,
                entityName: ch.name,
                entityKind: "channel",
            });
        }
    }
    return findings;
}

export function detectAnnouncementOpenToEveryone(state: any): Finding[] {
    const findings: Finding[] = [];
    const everyoneId = state.guild.id;
    const everyoneRole = state.roles.find((r: any) => r.id === everyoneId);
    const baseCanSend = !everyoneRole || everyoneRole.permissions.names.includes("SendMessages");
    for (const ch of state.channels) {
        if (ch.type !== "announcement") continue;
        const cat = ch.parentId ? state.categories.find((c: any) => c.id === ch.parentId) : null;
        const catEv = cat?.overwrites?.find((o: any) => o.targetId === everyoneId);
        const chEv = ch.overwrites?.find((o: any) => o.targetId === everyoneId);
        let canSend = baseCanSend;
        if (catEv?.deny.names.includes("SendMessages")) canSend = false;
        if (catEv?.allow.names.includes("SendMessages")) canSend = true;
        if (chEv?.deny.names.includes("SendMessages")) canSend = false;
        if (chEv?.allow.names.includes("SendMessages")) canSend = true;
        if (canSend) {
            findings.push({
                severity: "warning",
                check: "announcement-open-posting",
                message: `announcement channel "${ch.name}" allows @everyone to post (typically bot-only / mod-only)`,
                entityId: ch.id,
                entityName: ch.name,
                entityKind: "channel",
            });
        }
    }
    return findings;
}
