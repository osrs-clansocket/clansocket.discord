import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { RESTJSONErrorCodes, type WebhookEditOptions } from "discord.js";
import { absentOn } from "../adapters/bridge.adapter.ts";
import { defineVerb } from "../../core/registries/verb.registry.ts";
import { FieldEdit, noOpEditResult } from "../../core/rules/difference.rule.ts";
import { fetchChannel } from "../readers/guild.reader.ts";

interface WebhookEdit {
    name?: string;
    channel?: string;
    avatar?: string;
}

function avatarFile(avatar: string | undefined): string | null {
    if (!avatar) {
        return null;
    }
    const avatarPath = resolve(process.cwd(), avatar);
    if (!existsSync(avatarPath)) {
        throw new Error(`avatar file not found at ${avatarPath}`);
    }
    return avatarPath;
}

function webhookEditOptions(changes: Partial<WebhookEdit>): WebhookEditOptions {
    return {
        ...(changes.name ? { name: changes.name } : {}),
        ...(changes.channel ? { channel: changes.channel } : {}),
        ...(changes.avatar ? { avatar: readFileSync(changes.avatar) } : {}),
    };
}

async function fetchHookChannel(guild: Parameters<typeof fetchChannel>[0], id: string) {
    const ch = await fetchChannel(guild, id);
    if (!("createWebhook" in ch)) {
        throw new Error(`channel ${id} takes no webhook (type ${ch.type})`);
    }
    return ch;
}

export const webhookCreate = defineVerb({
    meta: {
        name: "webhook:create",
        summary: "create a webhook on a channel (returns url in stdout; never logged in audit summary)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "name", type: "string", required: true, description: "webhook name" },
            { name: "avatar", type: "string", description: "local file path for avatar image" },
        ],
        examples: ['csdiscord webhook:create --channel 12345 --name "github-app" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) {
            throw new Error("webhook:create requires --channel");
        }
        if (!flags.name) {
            throw new Error("webhook:create requires --name");
        }
        const ch = await fetchHookChannel(await bridge.getGuild(), flags.channel);
        return {
            action: "create webhook",
            channelId: flags.channel,
            channelName: ch.name,
            name: flags.name,
            avatarPath: avatarFile(flags.avatar),
            description: `create webhook "${flags.name}" on #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const ch = await fetchHookChannel(await bridge.getGuild(), plan.channelId);
        const wh = await ch.createWebhook({
            name: plan.name,
            ...(plan.avatarPath ? { avatar: readFileSync(plan.avatarPath) } : {}),
        });
        return {
            result: { id: wh.id, name: wh.name, url: wh.url, channelId: plan.channelId },
            inverse: { verb: "webhook:delete", args: { id: wh.id } },
            summary: `created webhook "${wh.name}" on #${plan.channelName} (id=${wh.id})`,
        };
    },
});

interface WebhookEditFlags {
    name?: string | undefined;
    channel?: string | undefined;
    avatar?: string | undefined;
}

function webhookEditOf(flags: WebhookEditFlags, wh: { name: string; channelId: string }): FieldEdit<WebhookEdit> {
    const edit = new FieldEdit<WebhookEdit>();
    edit.field("name", flags.name, wh.name);
    edit.field("channel", flags.channel, wh.channelId);
    const avatarPath = avatarFile(flags.avatar);
    if (avatarPath) {
        edit.changes.avatar = avatarPath;
    }
    return edit;
}

export const webhookEdit = defineVerb({
    meta: {
        name: "webhook:edit",
        summary: "edit webhook name, channel, or avatar (preserves webhook id + url)",
        destructive: true,
        flags: [
            { name: "id", type: "string", required: true, description: "webhook id" },
            { name: "name", type: "string", description: "new name" },
            { name: "channel", type: "string", description: "new channel id (move webhook)" },
            { name: "avatar", type: "string", description: "local file path for new avatar image" },
        ],
        examples: ['csdiscord webhook:edit --id 12345 --name "github-archive" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("webhook:edit requires --id");
        }
        const guild = await bridge.getGuild();
        const wh = await guild.client.fetchWebhook(flags.id).catch(absentOn(RESTJSONErrorCodes.UnknownWebhook));
        if (!wh) {
            throw new Error(`webhook ${flags.id} not found`);
        }
        const edit = webhookEditOf(flags, wh);
        const changed = Object.keys(edit.changes).join(", ");
        return {
            action: "edit webhook",
            id: flags.id,
            currentName: wh.name,
            channelId: wh.channelId,
            changes: edit.changes,
            prior: edit.prior,
            description: edit.empty ? `no-op on ${wh.name}` : `edit webhook ${wh.name}: ${changed}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) {
            return noOpEditResult(plan);
        }
        const guild = await bridge.getGuild();
        const wh = await guild.client.fetchWebhook(plan.id);
        await wh.edit(webhookEditOptions(plan.changes));
        const restore = { verb: "webhook:edit", args: { id: plan.id, ...plan.prior } };
        const loss = plan.changes.avatar ? " (no inverse for the avatar: the former picture is not kept)" : "";
        return {
            result: { id: wh.id, name: wh.name, changed: Object.keys(plan.changes) },
            inverse: Object.keys(plan.prior).length > 0 ? restore : null,
            summary: `edited webhook "${wh.name}" (id=${wh.id}): changed \`${Object.keys(plan.changes).join("`, `")}\`${loss}`,
        };
    },
});

export const webhookDelete = defineVerb({
    meta: {
        name: "webhook:delete",
        summary: "delete a webhook (inverse creates a new one with the same name but NEW token)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "webhook id" }],
        examples: ["csdiscord webhook:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) {
            throw new Error("webhook:delete requires --id");
        }
        const client = await bridge.getClient();
        const wh = await client.fetchWebhook(flags.id).catch(absentOn(RESTJSONErrorCodes.UnknownWebhook));
        if (!wh) {
            throw new Error(`webhook ${flags.id} not found`);
        }
        return {
            action: "delete webhook",
            id: flags.id,
            name: wh.name,
            channelId: wh.channelId,
            description: `delete webhook "${wh.name}" (id=${flags.id})`,
        };
    },
    async apply({ bridge, plan }) {
        const client = await bridge.getClient();
        const wh = await client.fetchWebhook(plan.id);
        await wh.delete("csdiscord webhook:delete");
        return {
            result: { id: plan.id, name: plan.name, deleted: true },
            inverse: { verb: "webhook:create", args: { channel: plan.channelId, name: plan.name } },
            summary: `deleted webhook "${plan.name}" (id=${plan.id}). consumers of the prior URL must be re-pointed at the inverse-created webhook.`,
        };
    },
});
