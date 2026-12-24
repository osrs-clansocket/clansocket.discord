import type { ButtonInteraction } from "discord.js";
import type { Bridge } from "./bridge.types.ts";

export interface HandlerMeta {
    customId: string;
    description: string;
}

export interface HandlerContext {
    interaction: ButtonInteraction;
    bridge: Bridge;
    config: Record<string, unknown>;
}

export interface HandlerResult {
    posted: boolean;
    reason?: string;
}

export interface HandlerModule {
    meta: HandlerMeta;
    handle: (ctx: HandlerContext) => Promise<HandlerResult>;
}
