import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "webhook:create",
        summary: "create a webhook on a channel (returns url in stdout; never logged in audit summary)",
        destructive: true,
        flags: [
            { name: "channel", type: "string", required: true, description: "channel id" },
            { name: "name", type: "string", required: true, description: "webhook name" },
            { name: "avatar", type: "string", description: "local file path for avatar image" },
        ],
        examples: ['csd webhook:create --channel 12345 --name "github-app" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.channel) throw new Error("webhook:create requires --channel");
        if (!flags.name) throw new Error("webhook:create requires --name");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.channel);
        if (!ch) throw new Error(`channel ${flags.channel} not found`);
        if (!ch.isTextBased?.()) throw new Error(`channel ${flags.channel} is not text-based`);
        let avatarPath = null;
        if (flags.avatar) {
            avatarPath = resolve(process.cwd(), flags.avatar);
            if (!existsSync(avatarPath)) throw new Error(`avatar file not found at ${avatarPath}`);
        }
        return {
            action: "create webhook",
            channelId: flags.channel,
            channelName: ch.name,
            name: flags.name,
            avatarPath,
            description: `create webhook "${flags.name}" on #${ch.name}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.channelId);
        const opts: Record<string, any> = { name: plan.name };
        if (plan.avatarPath) opts.avatar = readFileSync(plan.avatarPath);
        const wh = await ch.createWebhook(opts);
        return {
            result: { id: wh.id, name: wh.name, url: wh.url, channelId: plan.channelId },
            inverse: { verb: "webhook:delete", args: { id: wh.id } },
            summary: `created webhook "${wh.name}" on #${plan.channelName} (id=${wh.id})`,
        };
    },
});
