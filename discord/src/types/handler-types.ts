export interface HandlerMeta {
    customId: string;
    description: string;
}

export interface HandlerContext {
    interaction: any;
    bridge: any;
    config: Record<string, any>;
}

export interface HandlerResult {
    posted: boolean;
    reason?: string;
}

export interface HandlerModule {
    meta: HandlerMeta;
    handle: (ctx: HandlerContext) => Promise<HandlerResult>;
}
