import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import type { BufferResolvable, Guild } from "discord.js";
import { defineVerb } from "../../core/registries/verb.registry.ts";

const IMAGE_SIZE = 1024;

interface ImageKind {
    kind: string;
    summary: string;
    pathDescription: string;
    urlDescription: string;
    examples: string[];
    current: (guild: Guild) => string | null;
    set: (guild: Guild, data: BufferResolvable, reason: string) => Promise<unknown>;
    resultKey: string;
    priorKey: string;
}

type ImageSource = { type: "file"; path: string } | { type: "url"; url: string };

interface ImageFlags {
    path?: string | undefined;
    url?: string | undefined;
}

function sourceOf(kind: string, flags: ImageFlags): ImageSource {
    if (flags.path) {
        const resolved = resolve(process.cwd(), flags.path);
        if (!existsSync(resolved)) {
            throw new Error(`${kind} file not found at ${resolved}`);
        }
        return { type: "file", path: resolved };
    }
    if (flags.url) {
        return { type: "url", url: flags.url };
    }
    throw new Error(`guild:${kind} requires --path or --url`);
}

interface ImagePlan {
    action: string;
    source: ImageSource;
    description: string;
    [prior: string]: unknown;
}

async function planImage(image: ImageKind, guild: Guild, flags: ImageFlags) {
    const source = sourceOf(image.kind, flags);
    const plan: ImagePlan = {
        action: `set guild ${image.kind}`,
        source,
        description: `set guild ${image.kind} from ${source.type === "file" ? source.path : source.url}`,
    };
    plan[image.priorKey] = image.current(guild);
    return plan;
}

async function applyImage(image: ImageKind, guild: Guild, plan: ImagePlan) {
    const name = `guild:${image.kind}`;
    const data = plan.source.type === "file" ? readFileSync(plan.source.path) : plan.source.url;
    await image.set(guild, data, `csdiscord ${name}`);
    const prior = plan[image.priorKey];
    return {
        result: { [image.resultKey]: image.current(guild) },
        inverse: typeof prior === "string" && prior ? { verb: name, args: { url: prior } } : null,
        summary: `guild ${image.kind} set`,
    };
}

function defineImageVerb(image: ImageKind) {
    return defineVerb({
        meta: {
            name: `guild:${image.kind}`,
            summary: image.summary,
            destructive: true,
            flags: [
                { name: "path", type: "string", description: image.pathDescription },
                { name: "url", type: "string", description: image.urlDescription },
            ],
            examples: image.examples,
        },
        plan: async ({ bridge, flags }) => planImage(image, await bridge.getGuild(), flags),
        apply: async ({ bridge, plan }) => applyImage(image, await bridge.getGuild(), plan),
    });
}

export const guildIcon = defineImageVerb({
    kind: "icon",
    summary: "set the guild icon from a local file path or URL",
    pathDescription: "local file path (PNG, JPG, or GIF)",
    urlDescription: "image URL (discord fetches it)",
    examples: [
        'csdiscord guild:icon --path "assets/discord/icon.png" --apply',
        'csdiscord guild:icon --url "https://example.com/icon.png" --apply',
    ],
    current: (guild) => guild.iconURL({ size: IMAGE_SIZE }) ?? null,
    set: (guild, data, reason) => guild.setIcon(data, reason),
    resultKey: "iconUrl",
    priorKey: "priorIconUrl",
});

export const guildBanner = defineImageVerb({
    kind: "banner",
    summary: "set the guild banner from a local file path or URL (requires boost lvl 2)",
    pathDescription: "local file path (PNG, JPG, or GIF)",
    urlDescription: "image URL",
    examples: ['csdiscord guild:banner --path "assets/discord/banner.png" --apply'],
    current: (guild) => guild.bannerURL({ size: IMAGE_SIZE }) ?? null,
    set: (guild, data, reason) => guild.setBanner(data, reason),
    resultKey: "bannerUrl",
    priorKey: "priorBannerUrl",
});

export const guildSplash = defineImageVerb({
    kind: "splash",
    summary: "set the invite splash from a local file path or URL (requires boost lvl 1)",
    pathDescription: "local file path",
    urlDescription: "image URL",
    examples: ['csdiscord guild:splash --path "assets/discord/splash.png" --apply'],
    current: (guild) => guild.splashURL({ size: IMAGE_SIZE }) ?? null,
    set: (guild, data, reason) => guild.setSplash(data, reason),
    resultKey: "splashUrl",
    priorKey: "priorSplashUrl",
});
