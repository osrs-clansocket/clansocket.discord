import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineVerb } from "../bridge/verb-registry.ts";

export default defineVerb({
    meta: {
        name: "guild:splash",
        summary: "set the invite splash from a local file path or URL (requires boost lvl 1)",
        destructive: true,
        flags: [
            { name: "path", type: "string", description: "local file path" },
            { name: "url", type: "string", description: "image URL" },
        ],
        examples: ['csd guild:splash --path "assets/discord/splash.png" --apply'],
    },
    async plan({ bridge, flags }) {
        if (!flags.path && !flags.url) throw new Error("guild:splash requires --path or --url");
        const guild = await bridge.getGuild();
        let source;
        if (flags.path) {
            const resolved = resolve(process.cwd(), flags.path);
            if (!existsSync(resolved)) throw new Error(`splash file not found at ${resolved}`);
            source = { type: "file", path: resolved };
        } else {
            source = { type: "url", url: flags.url };
        }
        return {
            action: "set guild splash",
            source,
            priorSplashUrl: guild.splashURL({ size: 1024 }) ?? null,
            description: `set guild splash from ${source.type === "file" ? source.path : source.url}`,
        };
    },
    async apply({ bridge, plan }) {
        const guild = await bridge.getGuild();
        const data = plan.source.type === "file" ? readFileSync(plan.source.path) : plan.source.url;
        await guild.setSplash(data, "csd guild:splash");
        return {
            result: { splashUrl: guild.splashURL({ size: 1024 }) ?? null },
            inverse: plan.priorSplashUrl ? { verb: "guild:splash", args: { url: plan.priorSplashUrl } } : null,
            summary: "guild splash set",
        };
    },
});
