import { tagChannel, tagRole, inlineCode, codeBlock } from "../bridge/audit-formatter.ts";
import { AUDIT_TITLE_APPLY } from "../strings/audit-strings.ts";

const PERM_LINE_CAP = 25;
const ERR_LINE_CAP = 10;
const FIELD_VALUE_CAP = 1024;
const BULLET = "* ";
const COLOR_OK = 5763719;
const COLOR_PARTIAL = 16705372;
const COLOR_FAIL = 15548997;

interface Field {
    name: string;
    value: string;
}

function joinBullets(items: string[]): string {
    return items.map((i) => BULLET + i).join("\n");
}

function capValue(value: string): string {
    if (value.length <= FIELD_VALUE_CAP) return value;
    return value.slice(0, FIELD_VALUE_CAP - 3) + "...";
}

function fieldOf(name: string, value: string | null): Field | null {
    if (!value) return null;
    return { name, value: capValue(value) };
}

function rolesCreateField(items: any[], refMap: any, everyoneId?: string): Field | null {
    if (!items.length) return null;
    const list = items.map((r) => {
        const id = refMap.roles[r.ref];
        return id ? `${tagRole(id, everyoneId)} ${inlineCode(id)}` : `${inlineCode(r.name)} (no id)`;
    });
    return fieldOf(`Roles created (${list.length})`, list.join(", "));
}

function rolesUpdateField(items: any[], everyoneId?: string): Field | null {
    if (!items.length) return null;
    const list = items.map((r) => {
        const changes = Object.keys(r.changes).join("`, `");
        return `${tagRole(r.id, everyoneId)} \`${changes}\``;
    });
    return fieldOf(`Roles updated (${list.length})`, joinBullets(list));
}

function rolesPositionField(items: any[], everyoneId?: string): Field | null {
    if (!items.length) return null;
    const list = items.map((r) => `${tagRole(r.id, everyoneId)} \`${r.currentPosition}\` → \`${r.newPosition}\``);
    return fieldOf(`Roles repositioned (${list.length})`, joinBullets(list));
}

function categoriesCreateField(items: any[], refMap: any): Field | null {
    if (!items.length) return null;
    const list = items.map((c) => {
        const id = refMap.categories[c.ref];
        return id ? `${tagChannel(id)} ${inlineCode(id)}` : `${inlineCode(c.name)} (no id)`;
    });
    return fieldOf(`Categories created (${list.length})`, list.join(", "));
}

function channelsCreateField(items: any[], refMap: any): Field | null {
    if (!items.length) return null;
    const list = items.map((c) => {
        const id = refMap.channels[c.ref];
        return id ? `${tagChannel(id)} ${inlineCode(id)} (${c.type})` : `${inlineCode(c.name)} (no id)`;
    });
    return fieldOf(`Channels created (${list.length})`, list.join(", "));
}

function channelsUpdateField(items: any[]): Field | null {
    if (!items.length) return null;
    const list = items.map((c) => {
        const changes = Object.keys(c.changes).join("`, `");
        return `${tagChannel(c.id)} \`${changes}\``;
    });
    return fieldOf(`Channels updated (${list.length})`, joinBullets(list));
}

function categoriesUpdateField(items: any[] | undefined): Field | null {
    if (!Array.isArray(items) || !items.length) return null;
    const list = items.map((c) => {
        const changes = Object.keys(c.changes).join("`, `");
        return `${tagChannel(c.id)} \`${changes}\``;
    });
    return fieldOf(`Categories updated (${list.length})`, joinBullets(list));
}

function webhooksUpdateField(items: any[] | undefined): Field | null {
    if (!Array.isArray(items) || !items.length) return null;
    const list = items.map((w) => {
        const changes = Object.keys(w.changes).join("`, `");
        return `\`${w.name}\` \`${changes}\``;
    });
    return fieldOf(`Webhooks updated (${list.length})`, joinBullets(list));
}

function permissionsField(items: any[], everyoneId?: string): Field | null {
    if (!items.length) return null;
    const lines = items.slice(0, PERM_LINE_CAP).map((p) => {
        const ch = p.channelId ? tagChannel(p.channelId) : p.channel;
        const role = p.roleId ? tagRole(p.roleId, everyoneId) : p.role;
        const a = p.allowNames || "-";
        const d = p.denyNames || "-";
        return `${role} on ${ch} allow=[${a}] deny=[${d}]`;
    });
    if (items.length > PERM_LINE_CAP) {
        lines.push(`… and ${items.length - PERM_LINE_CAP} more`);
    }
    return fieldOf(`Permission overwrites (${items.length})`, joinBullets(lines));
}

function guildField(guild: any): Field | null {
    if (!guild) return null;
    const items: string[] = [];
    const changedKeys = Object.keys(guild.changes);
    if (changedKeys.length) items.push(`fields: \`${changedKeys.join("`, `")}\``);
    if (guild.icon) items.push(`icon: \`${guild.icon.path}\``);
    if (guild.banner) items.push(`banner: \`${guild.banner.path}\``);
    if (guild.splash) items.push(`splash: \`${guild.splash.path}\``);
    return fieldOf("Guild updated", items.join(" · "));
}

function messagesField(items: any[]): Field | null {
    if (!items.length) return null;
    const list = items.map((m) => {
        const ch = m.channelId ? tagChannel(m.channelId) : m.channel;
        return `${ch} key=\`${m.idempotencyKey}\``;
    });
    return fieldOf(`Messages sent (${list.length})`, joinBullets(list));
}

function webhooksField(items: any[]): Field | null {
    if (!items.length) return null;
    const list = items.map((w) => {
        const ch = w.channelId ? tagChannel(w.channelId) : w.channel;
        return `\`${w.name}\` on ${ch} (URL captured in journal)`;
    });
    return fieldOf(`Webhooks created (${list.length})`, joinBullets(list));
}

function deletesField(diffDelete: any): Field | null {
    const total = diffDelete.channels.length + diffDelete.categories.length + diffDelete.roles.length;
    if (!total) return null;
    const lines: string[] = [];
    for (const c of diffDelete.channels) lines.push(`channel \`${c.name}\` ${inlineCode(c.id)}`);
    for (const cat of diffDelete.categories) {
        const childSuffix = cat.children.length ? ` + ${cat.children.length} children` : "";
        lines.push(`category \`${cat.name}\` ${inlineCode(cat.id)}${childSuffix}`);
    }
    for (const r of diffDelete.roles) lines.push(`role \`${r.name}\` ${inlineCode(r.id)}`);
    return fieldOf(`Deleted (${total})`, joinBullets(lines));
}

function errorsField(errors: any[]): Field | null {
    if (!errors.length) return null;
    const errLines = errors.slice(0, ERR_LINE_CAP).map((e) => `\`${e.label}\` — ${e.message}`);
    if (errors.length > ERR_LINE_CAP) errLines.push(`… and ${errors.length - ERR_LINE_CAP} more`);
    return fieldOf("Errors", codeBlock(errLines.join("\n")));
}

function pickColor(opsCount: number, errorCount: number): number {
    if (errorCount === 0) return COLOR_OK;
    if (opsCount > 0) return COLOR_PARTIAL;
    return COLOR_FAIL;
}

interface SummaryInput {
    diff: any;
    refMap: any;
    ops: any[];
    errors: any[];
    everyoneId?: string;
}

export function renderApplySummary({ diff, refMap, ops, errors, everyoneId }: SummaryInput): {
    embeds: any[];
} {
    const fields: (Field | null)[] = [
        rolesCreateField(diff.roles.create, refMap, everyoneId),
        rolesUpdateField(diff.roles.update, everyoneId),
        rolesPositionField(diff.roles.position, everyoneId),
        categoriesCreateField(diff.categories.create, refMap),
        categoriesUpdateField(diff.categories.update),
        channelsCreateField(diff.channels.create, refMap),
        channelsUpdateField(diff.channels.update),
        permissionsField(diff.permissions.set, everyoneId),
        guildField(diff.guild),
        diff.onboarding ? { name: "Onboarding", value: "updated" } : null,
        messagesField(diff.messages.send),
        webhooksField(diff.webhooks?.create ?? []),
        webhooksUpdateField(diff.webhooks?.update),
        deletesField(diff.delete),
        errorsField(errors),
    ];
    const embed = {
        title: AUDIT_TITLE_APPLY,
        description: `**${ops.length}** ops · **${errors.length}** errors`,
        color: pickColor(ops.length, errors.length),
        fields: fields.filter((f): f is Field => f !== null),
        timestamp: new Date().toISOString(),
    };
    return { embeds: [embed] };
}
