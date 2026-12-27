import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { loadBrand } from "../readers/brand.reader.ts";
import type { BridgeConfig } from "../../core/types/bridge.types.ts";

export function loadEnvFile(): void {
    const envPath = resolve(process.cwd(), ".env");
    if (existsSync(envPath)) {
        loadDotenv({ path: envPath, quiet: true });
    }
}

const POSTURES = ["strict", "yolo"];
const PLACEHOLDER_TOKENS = ["replace-with-bot-token", ""];
const PLACEHOLDER_IDS = ["000000000000000000", ""];

function isPlaceholder(value: string | null | undefined, placeholders: string[]): boolean {
    return value === undefined || value === null || placeholders.includes(value);
}

function given(value: string | undefined, placeholders: string[], name: string, missing: string[]): string {
    if (value === undefined || isPlaceholder(value, placeholders)) {
        missing.push(name);
        return "";
    }
    return value;
}

function optionalId(value: string | undefined): string | null {
    return value === undefined || isPlaceholder(value, PLACEHOLDER_IDS) ? null : value;
}

export interface BridgeInput {
    brandConfigPath?: string | undefined;
    botToken?: string | undefined;
    guildId?: string | undefined;
    ownerUserId?: string | undefined;
    auditChannelId?: string | undefined;
    posture?: string | undefined;
    logLevel?: string | undefined;
    brand?: ReturnType<typeof loadBrand> | undefined;
}

function requiredOf(input: BridgeInput, missing: string[]) {
    const env = process.env;
    const token = input.botToken ?? env["DISCORD_BOT_TOKEN"];
    const guildId = input.guildId ?? env["DISCORD_GUILD_ID"];
    return {
        botToken: given(token, PLACEHOLDER_TOKENS, "botToken (DISCORD_BOT_TOKEN)", missing),
        guildId: given(guildId, PLACEHOLDER_IDS, "guildId (DISCORD_GUILD_ID)", missing),
    };
}

function optionalOf(input: BridgeInput) {
    const env = process.env;
    const brandPath = input.brandConfigPath ?? env["BRAND_CONFIG_PATH"];
    return {
        ownerUserId: optionalId(input.ownerUserId ?? env["DISCORD_OWNER_USER_ID"]),
        auditChannelId: optionalId(input.auditChannelId ?? env["DISCORD_AUDIT_CHANNEL_ID"]),
        posture: (input.posture ?? env["DESTRUCTIVE_POSTURE"] ?? "strict").toLowerCase(),
        logLevel: (input.logLevel ?? env["BRIDGE_LOG_LEVEL"] ?? "info").toLowerCase(),
        brand: input.brand ?? loadBrand(brandPath === undefined ? {} : { path: brandPath }),
    };
}

export function resolveConfig(input: BridgeInput = {}): Readonly<BridgeConfig> {
    const missing: string[] = [];
    const config = { ...requiredOf(input, missing), ...optionalOf(input) };
    if (missing.length) {
        const names = missing.join(", ");
        throw new Error(`createBridge: missing required config: ${names}. Provide via factory args or env vars.`);
    }
    if (!POSTURES.includes(config.posture)) {
        throw new Error(`createBridge: posture must be one of ${POSTURES.join("|")}, got "${config.posture}"`);
    }
    return Object.freeze(config);
}

export const VALID_POSTURES = POSTURES;

export function needsPreview({ posture }: Pick<BridgeConfig, "posture">): boolean {
    return posture !== "yolo";
}

export function guildFilePath(stem: string, ext: string, opts: { dir?: string; guildId?: string } = {}): string {
    const name = opts.guildId ? `${stem}.${opts.guildId}.${ext}` : `${stem}.${ext}`;
    return resolve(opts.dir ?? process.cwd(), name);
}
