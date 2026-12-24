import type { Client, Guild } from "discord.js";
import type { BrandConfig } from "./brand.types.ts";

export interface BridgeConfig {
    botToken: string;
    guildId: string;
    ownerUserId: string | null;
    auditChannelId: string | null;
    posture: string;
    logLevel: string;
    brand: BrandConfig | null;
}

export interface Bridge {
    readonly config: Readonly<BridgeConfig>;
    ready(): Promise<Bridge>;
    getClient(): Promise<Client>;
    getGuild(): Promise<Guild>;
    close(): Promise<void>;
}
