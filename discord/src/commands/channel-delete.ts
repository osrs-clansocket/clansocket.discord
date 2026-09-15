const TYPE_BACK = { 0: "text", 2: "voice", 4: "category", 5: "announcement", 13: "stage", 15: "forum", 16: "media" };

import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "channel:delete",
        summary: "delete a channel (inverse restores topology shape; message history NOT restored)",
        destructive: true,
        flags: [{ name: "id", type: "string", required: true, description: "channel id" }],
        examples: ["csd channel:delete --id 12345", "csd channel:delete --id 12345 --apply"],
    },
    async plan({ bridge, flags }) {
        if (!flags.id) throw new Error("channel:delete requires --id");
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(flags.id);
        if (!ch) throw new Error(`channel ${flags.id} not found`);
        let messageCount = 0;
        if (ch.isTextBased?.()) {
            try {
                const recent = await ch.messages.fetch({ limit: 1 });
                messageCount = recent.size;
            } catch {
                messageCount = 0;
            }
        }
        return {
            action: "delete channel",
            id: flags.id,
            name: ch.name,
            type: TYPE_BACK[ch.type] ?? "text",
            parentId: ch.parentId ?? null,
            topic: ch.topic ?? null,
            slowmode: ch.rateLimitPerUser ?? null,
            nsfw: ch.nsfw ?? false,
            messageCount,
            description: `delete #${ch.name}${messageCount > 0 ? " (has message history — inverse will not restore messages)" : ""}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const ch = await guild.channels.fetch(plan.id);
        await ch.delete("csd channel:delete");
        const canRestore = plan.messageCount === 0;
        const inverse = canRestore
            ? {
                  verb: "channel:create",
                  args: {
                      name: plan.name,
                      type: plan.type,
                      parent: plan.parentId ?? undefined,
                      topic: plan.topic ?? undefined,
                      slowmode: plan.slowmode ?? undefined,
                      nsfw: plan.nsfw,
                  },
              }
            : null;
        return {
            result: { id: plan.id, name: plan.name },
            inverse,
            summary: canRestore
                ? `deleted channel \`${plan.name}\` \`${plan.id}\` (topology-restorable)`
                : `deleted channel \`${plan.name}\` \`${plan.id}\` (no inverse — had message history)`,
        };
    },
});
