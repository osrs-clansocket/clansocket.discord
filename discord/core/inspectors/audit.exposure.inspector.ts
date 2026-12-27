import type { Finding } from "../types/finding.types.ts";
import type { AuditState, CaptureOverwrite } from "../types/audit.types.ts";
import type { GuildConfig } from "../types/preset.types.ts";
import { collectChannelHintMap } from "../resolvers/hint.resolver.ts";
import { sampled } from "../formatters/finding.formatter.ts";
import { findById } from "../resolvers/reference.resolver.ts";

const INVITE_SAMPLE = 5;
const AUTOMOD_KEYWORD = 1;
const AUTOMOD_SPAM = 3;
const SEND = "SendMessages";

export function detectUnusedInvites(state: AuditState): Finding[] {
    const unused = (state.invites ?? []).filter((i) => i.uses === 0);
    if (unused.length === 0) {
        return [];
    }
    const codes = sampled(
        unused.map((i) => i.code),
        INVITE_SAMPLE,
    );
    return [
        {
            severity: "info",
            check: "unused-invite",
            message: `invites with 0 uses (${unused.length}/${state.invites?.length ?? 0}): ${codes}`,
        },
    ];
}

export function detectMissingAutomod(state: AuditState): Finding[] {
    if (!state.automod) {
        return [];
    }
    const findings: Finding[] = [];
    const types = new Set(state.automod.map((r) => r.triggerType));
    if (!types.has(AUTOMOD_KEYWORD)) {
        findings.push({
            severity: "info",
            check: "missing-automod-keyword",
            message: "no automod KEYWORD filter rule: consider one for slurs and spam patterns",
        });
    }
    if (!types.has(AUTOMOD_SPAM)) {
        findings.push({
            severity: "info",
            check: "missing-automod-spam",
            message: "no automod SPAM filter rule (discord-native generic spam detection)",
        });
    }
    return findings;
}

export function detectFeedChannelsWithoutWebhook(state: AuditState, config: GuildConfig | undefined): Finding[] {
    if (!state.webhooks) {
        return [];
    }
    const channelHints = collectChannelHintMap(config);
    const hooked = new Set(state.webhooks.map((w) => w.channelId));
    return state.channels
        .filter((ch) => channelHints.get(ch.id)?.webhookExpected)
        .filter((ch) => !hooked.has(ch.id))
        .map((ch) => ({
            severity: "warning",
            check: "feed-channel-missing-webhook",
            message: `channel "${ch.name}" is marked webhookExpected but has no webhook attached`,
            entityId: ch.id,
            entityName: ch.name,
            entityKind: "channel",
        }));
}

function sendAfter(canSend: boolean, overwrite: CaptureOverwrite | undefined): boolean {
    if (overwrite?.allow.names.includes(SEND)) {
        return true;
    }
    return overwrite?.deny.names.includes(SEND) ? false : canSend;
}

export function detectAnnouncementOpenToEveryone(state: AuditState): Finding[] {
    const everyoneId = state.guild.id;
    const everyoneRole = findById(state.roles, everyoneId);
    const baseCanSend = !everyoneRole || everyoneRole.permissions.names.includes(SEND);
    const everyoneOf = (overwrites: CaptureOverwrite[] | undefined) =>
        overwrites?.find((o) => o.targetId === everyoneId);
    return state.channels
        .filter((ch) => ch.type === "announcement")
        .filter((ch) => {
            const catEv = everyoneOf(findById(state.categories, ch.parentId)?.overwrites);
            return sendAfter(sendAfter(baseCanSend, catEv), everyoneOf(ch.overwrites));
        })
        .map((ch) => ({
            severity: "warning",
            check: "announcement-open-posting",
            message: `announcement channel "${ch.name}" allows @everyone to post (typically bot-only / mod-only)`,
            entityId: ch.id,
            entityName: ch.name,
            entityKind: "channel",
        }));
}
