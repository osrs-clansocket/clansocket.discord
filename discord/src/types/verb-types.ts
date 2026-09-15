export interface VerbFlag {
    name: string;
    type: "string" | "number" | "boolean";
    required?: boolean;
    description: string;
    default?: unknown;
}

export interface VerbMeta {
    name: string;
    summary: string;
    destructive: boolean;
    flags?: VerbFlag[];
    examples?: string[];
}

export interface VerbContext {
    bridge: any;
    flags: Record<string, any>;
    positional?: string[];
}

export interface VerbApplyContext {
    bridge: any;
    plan: any;
    flags: Record<string, any>;
}

export interface VerbApplyResult {
    result: any;
    inverse: { verb: string; args: Record<string, any> } | null;
    summary: string;
}

export interface VerbModule {
    meta: VerbMeta;
    run?: (ctx: VerbContext) => Promise<any>;
    plan?: (ctx: VerbContext) => Promise<any>;
    apply?: (ctx: VerbApplyContext) => Promise<VerbApplyResult>;
}
