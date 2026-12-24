import type { HandlerModule } from "../types/button.types.ts";

const HANDLERS = new Map<string, HandlerModule>();

export function defineHandler(mod: HandlerModule): HandlerModule {
    if (!mod.meta?.customId) {
        throw new Error("defineHandler: meta.customId required");
    }
    if (typeof mod.handle !== "function") {
        throw new Error(`defineHandler: ${mod.meta.customId} must export handle()`);
    }
    if (HANDLERS.has(mod.meta.customId)) {
        throw new Error(`defineHandler: handler ${mod.meta.customId} already registered`);
    }
    HANDLERS.set(mod.meta.customId, mod);
    return mod;
}

export function getHandler(customId: string): HandlerModule | undefined {
    return HANDLERS.get(customId);
}

export function listHandlers(): HandlerModule[] {
    return [...HANDLERS.values()];
}

export function getHandlerRegistry(): Map<string, HandlerModule> {
    return HANDLERS;
}
