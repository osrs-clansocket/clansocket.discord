import type { APIEmbed } from "discord.js";
import { tagChannel, tagRole, inlineCode, codeBlock, capField } from "../../core/formatters/markup.formatter.ts";
import type {
    AppliedOp,
    Diff,
    FailedOp,
    GuildDiff,
    MessageSend,
    PermissionSet,
    RolePosition,
    WebhookCreate,
} from "../../core/types/difference.types.ts";
import type { PermissionList, RefMap } from "../../core/types/preset.types.ts";
import { AUDIT_TITLE_APPLY } from "../strings/audit.strings.ts";

const PERM_LINE_CAP = 25;
const ERR_LINE_CAP = 10;
const BULLET = "* ";
const TONE_COLOR: Record<string, number> = { success: 5763719, warning: 16705372, error: 15548997 };

interface Field {
    name: string;
    value: string;
}

interface Created {
    ref: string;
    name: string;
}

interface Changed {
    changes: object;
}

interface CreatedList<T extends Created> {
    label: string;
    items: T[];
    ids: Record<string, string>;
    tagOf: (id: string) => string;
    suffixOf?: (item: T) => string;
}

export function outcomeTone(opsCount: number, errorCount: number): "success" | "warning" | "error" {
    if (errorCount === 0) {
        return "success";
    }
    if (opsCount > 0) {
        return "warning";
    }
    return "error";
}

function joinBullets(items: string[]): string {
    return items.map((i) => `${BULLET}${i}`).join("\n");
}

function fieldOf(name: string, value: string | null): Field | null {
    if (!value) {
        return null;
    }
    return { name, value: capField(value) };
}

function listText(list: PermissionList): string {
    return Array.isArray(list) ? list.join(",") : list;
}

function createdField<T extends Created>({ label, items, ids, tagOf, suffixOf }: CreatedList<T>): Field | null {
    if (!items.length) {
        return null;
    }
    const list = items.map((x) => {
        const id = ids[x.ref];
        return id ? `${tagOf(id)} ${inlineCode(id)}${suffixOf?.(x) ?? ""}` : `${inlineCode(x.name)} (no id)`;
    });
    return fieldOf(`${label} (${list.length})`, list.join(", "));
}

function updatedField<T extends Changed>(label: string, items: T[], tagOf: (item: T) => string): Field | null {
    if (!items.length) {
        return null;
    }
    const list = items.map((x) => `${tagOf(x)} \`${Object.keys(x.changes).join("`, `")}\``);
    return fieldOf(`${label} (${list.length})`, joinBullets(list));
}

function rolesPositionField(items: RolePosition[], everyoneId?: string): Field | null {
    if (!items.length) {
        return null;
    }
    const list = items.map((r) => `${tagRole(r.id, everyoneId)} \`${r.currentPosition}\` → \`${r.newPosition}\``);
    return fieldOf(`Roles repositioned (${list.length})`, joinBullets(list));
}

function permissionsField(items: PermissionSet[], everyoneId?: string): Field | null {
    if (!items.length) {
        return null;
    }
    const lines = items.slice(0, PERM_LINE_CAP).map((p) => {
        const ch = p.channelId ? tagChannel(p.channelId) : p.channel;
        const role = p.roleId ? tagRole(p.roleId, everyoneId) : p.role;
        const a = listText(p.allowNames) || "-";
        const d = listText(p.denyNames) || "-";
        return `${role} on ${ch} allow=[${a}] deny=[${d}]`;
    });
    if (items.length > PERM_LINE_CAP) {
        lines.push(`… and ${items.length - PERM_LINE_CAP} more`);
    }
    return fieldOf(`Permission overwrites (${items.length})`, joinBullets(lines));
}

function guildField(guild: GuildDiff | null): Field | null {
    if (!guild) {
        return null;
    }
    const changedKeys = Object.keys(guild.changes);
    const items = [
        changedKeys.length ? `fields: \`${changedKeys.join("`, `")}\`` : null,
        guild.icon ? `icon: \`${guild.icon.path}\`` : null,
        guild.banner ? `banner: \`${guild.banner.path}\`` : null,
        guild.splash ? `splash: \`${guild.splash.path}\`` : null,
    ];
    return fieldOf("Guild updated", items.filter((i) => i !== null).join(" · "));
}

function channelOf(item: { channelId: string | null; channel: string }): string {
    return item.channelId ? tagChannel(item.channelId) : item.channel;
}

function messagesField(items: MessageSend[]): Field | null {
    if (!items.length) {
        return null;
    }
    const list = items.map((m) => `${channelOf(m)} key=\`${m.idempotencyKey}\``);
    return fieldOf(`Messages sent (${list.length})`, joinBullets(list));
}

function webhooksField(items: WebhookCreate[]): Field | null {
    if (!items.length) {
        return null;
    }
    const list = items.map((w) => `\`${w.name}\` on ${channelOf(w)} (URL captured in journal)`);
    return fieldOf(`Webhooks created (${list.length})`, joinBullets(list));
}

function deletesField(diffDelete: Diff["delete"]): Field | null {
    const total = diffDelete.channels.length + diffDelete.categories.length + diffDelete.roles.length;
    if (!total) {
        return null;
    }
    const lines = [
        ...diffDelete.channels.map((c) => `channel \`${c.name}\` ${inlineCode(c.id)}`),
        ...diffDelete.categories.map((cat) => {
            const childSuffix = cat.children.length ? ` + ${cat.children.length} children` : "";
            return `category \`${cat.name}\` ${inlineCode(cat.id)}${childSuffix}`;
        }),
        ...diffDelete.roles.map((r) => `role \`${r.name}\` ${inlineCode(r.id)}`),
    ];
    return fieldOf(`Deleted (${total})`, joinBullets(lines));
}

function errorsField(errors: FailedOp[]): Field | null {
    if (!errors.length) {
        return null;
    }
    const errLines = errors.slice(0, ERR_LINE_CAP).map((e) => `\`${e.label}\`: ${e.message}`);
    if (errors.length > ERR_LINE_CAP) {
        errLines.push(`… and ${errors.length - ERR_LINE_CAP} more`);
    }
    return fieldOf("Errors", codeBlock(errLines.join("\n")));
}

interface SummaryInput {
    diff: Diff;
    refMap: RefMap;
    ops: AppliedOp[];
    errors: FailedOp[];
    everyoneId?: string | undefined;
}

function entityFields({ diff, refMap, everyoneId }: SummaryInput): (Field | null)[] {
    const roleTag = (id: string) => tagRole(id, everyoneId);
    return [
        createdField({ label: "Roles created", items: diff.roles.create, ids: refMap.roles, tagOf: roleTag }),
        updatedField("Roles updated", diff.roles.update, (r) => roleTag(r.id)),
        rolesPositionField(diff.roles.position, everyoneId),
        createdField({
            label: "Categories created",
            items: diff.categories.create,
            ids: refMap.categories,
            tagOf: tagChannel,
        }),
        updatedField("Categories updated", diff.categories.update, (c) => tagChannel(c.id)),
        createdField({
            label: "Channels created",
            items: diff.channels.create,
            ids: refMap.channels,
            tagOf: tagChannel,
            suffixOf: (c) => ` (${c.type})`,
        }),
        updatedField("Channels updated", diff.channels.update, (c) => tagChannel(c.id)),
    ];
}

export function renderApplySummary(input: SummaryInput): { embeds: APIEmbed[] } {
    const { diff, ops, errors, everyoneId } = input;
    const fields: (Field | null)[] = [
        ...entityFields(input),
        permissionsField(diff.permissions.set, everyoneId),
        guildField(diff.guild),
        diff.onboarding ? { name: "Onboarding", value: "updated" } : null,
        messagesField(diff.messages.send),
        webhooksField(diff.webhooks.create),
        updatedField("Webhooks updated", diff.webhooks.update, (w) => `\`${w.name}\``),
        deletesField(diff.delete),
        errorsField(errors),
    ];
    const embed: APIEmbed = {
        title: AUDIT_TITLE_APPLY,
        description: `**${ops.length}** ops · **${errors.length}** errors`,
        fields: fields.filter((f): f is Field => f !== null),
        timestamp: new Date().toISOString(),
    };
    const color = TONE_COLOR[outcomeTone(ops.length, errors.length)];
    if (color !== undefined) {
        embed.color = color;
    }
    return { embeds: [embed] };
}
