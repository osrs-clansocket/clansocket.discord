import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "guild:banner",
        summary: "set the guild banner from a local file path or URL (requires boost lvl 2)",
        destructive: true,
        flags: [
            { name: "path", type: "string", description: "local file path (PNG, JPG, or GIF)" },
            { name: "url", type: "string", description: "image URL" },
        ],
        examples: ['csd guild:banner --path "assets/discord/banner.png" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.path && !flags.url) throw new Error("guild:banner requires --path or --url");
        const guild = await bridge.getGuild();
        let source;
        if (flags.path) {
            const resolved = resolve(process.cwd(), flags.path);
            if (!existsSync(resolved)) throw new Error(`banner file not found at ${resolved}`);
            source = { type: "file", path: resolved };
        } else {
            source = { type: "url", url: flags.url };
        }
        return {
            action: "set guild banner",
            source,
            priorBannerUrl: guild.bannerURL({ size: 1024 }) ?? null,
            description: `set guild banner from ${source.type === "file" ? source.path : source.url}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const data = plan.source.type === "file" ? readFileSync(plan.source.path) : plan.source.url;
        await guild.setBanner(data, "csd guild:banner");
        return {
            result: { bannerUrl: guild.bannerURL({ size: 1024 }) ?? null },
            inverse: plan.priorBannerUrl ? { verb: "guild:banner", args: { url: plan.priorBannerUrl } } : null,
            summary: "guild banner set",
        };
    },
});
