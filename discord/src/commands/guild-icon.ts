import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "guild:icon",
        summary: "set the guild icon from a local file path or URL",
        destructive: true,
        flags: [
            { name: "path", type: "string", description: "local file path (PNG, JPG, or GIF)" },
            { name: "url", type: "string", description: "image URL (discord fetches it)" },
        ],
        examples: [
            'csd guild:icon --path "assets/discord/icon.png" --apply',
            'csd guild:icon --url "https://example.com/icon.png" --apply',
        ],
    },
    async plan({ bridge, flags }) {
        if (!flags.path && !flags.url) throw new Error("guild:icon requires --path or --url");
        const guild = await bridge.getGuild();
        let source;
        if (flags.path) {
            const resolved = resolve(process.cwd(), flags.path);
            if (!existsSync(resolved)) throw new Error(`icon file not found at ${resolved}`);
            source = { type: "file", path: resolved };
        } else {
            source = { type: "url", url: flags.url };
        }
        return {
            action: "set guild icon",
            source,
            priorIconUrl: guild.iconURL({ size: 1024 }) ?? null,
            description: `set guild icon from ${source.type === "file" ? source.path : source.url}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const data = plan.source.type === "file" ? readFileSync(plan.source.path) : plan.source.url;
        await guild.setIcon(data, "csd guild:icon");
        return {
            result: { iconUrl: guild.iconURL({ size: 1024 }) ?? null },
            inverse: plan.priorIconUrl ? { verb: "guild:icon", args: { url: plan.priorIconUrl } } : null,
            summary: "guild icon set",
        };
    },
});
