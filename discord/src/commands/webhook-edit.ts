import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";
import { diffField, noOpEditResult } from "../applier/diff-helpers.ts";

export default defineVerb({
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
        examples: ['csd webhook:edit --id 12345 --name "github-archive" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("webhook:edit requires --id");
        const guild = await bridge.getGuild();
        const wh = await guild.client.fetchWebhook(flags.id).catch(() => null);
        if (!wh) throw new Error(`webhook ${flags.id} not found`);
        let avatarPath = null;
        if (flags.avatar) {
            avatarPath = resolve(process.cwd(), flags.avatar);
            if (!existsSync(avatarPath)) throw new Error(`avatar file not found at ${avatarPath}`);
        }
        const changes: Record<string, any> = {};
        const prior: Record<string, any> = {};
        diffField(changes, prior, "name", flags.name, wh.name);
        diffField(changes, prior, "channel", flags.channel, wh.channelId);
        if (avatarPath) {
            changes.avatar = avatarPath;
            prior.avatar = null;
        }
        return {
            action: "edit webhook",
            id: flags.id,
            currentName: wh.name,
            channelId: wh.channelId,
            changes,
            prior,
            description:
                Object.keys(changes).length === 0
                    ? `no-op on ${wh.name}`
                    : `edit webhook ${wh.name}: ${Object.keys(changes).join(", ")}`,
        };
    },
    async apply({ bridge, plan }) {
        if (Object.keys(plan.changes).length === 0) return noOpEditResult(plan);
        const guild = await bridge.getGuild();
        const wh = await guild.client.fetchWebhook(plan.id);
        const editOpts: Record<string, any> = {};
        if (plan.changes.name) editOpts.name = plan.changes.name;
        if (plan.changes.channel) editOpts.channel = plan.changes.channel;
        if (plan.changes.avatar) editOpts.avatar = readFileSync(plan.changes.avatar);
        await wh.edit(editOpts);
        return {
            result: { id: wh.id, name: wh.name, changed: Object.keys(plan.changes) },
            inverse: { verb: "webhook:edit", args: { id: plan.id, ...plan.prior } },
            summary: `edited webhook "${wh.name}" (id=${wh.id}) — changed: \`${Object.keys(plan.changes).join("`, `")}\``,
        };
    },
});
