import type { Bridge } from "./bridge.types.ts";

export interface VerbFlag {
    readonly name: string;
    readonly type: "string" | "number" | "boolean";
    readonly required?: boolean;
    readonly description: string;
    readonly default?: unknown;
}

type ValueOf<T extends VerbFlag["type"]> = T extends "number" ? number : T extends "boolean" ? boolean : string;

type FlagValue<F extends VerbFlag> = ValueOf<F["type"]>;

export type FlagsOf<Fs extends readonly VerbFlag[]> = { [F in Fs[number] as F["name"]]?: FlagValue<F> | undefined };

export interface VerbMeta<Fs extends readonly VerbFlag[] = readonly VerbFlag[]> {
    name: string;
    summary: string;
    destructive: boolean;
    flags?: Fs;
    examples?: string[];
}

export interface VerbContext<Fs extends readonly VerbFlag[] = readonly VerbFlag[]> {
    bridge: Bridge;
    flags: FlagsOf<Fs>;
    positional?: string[] | undefined;
}

export interface VerbApplyContext<Fs extends readonly VerbFlag[] = readonly VerbFlag[], P = unknown> {
    bridge: Bridge;
    plan: P;
    flags: FlagsOf<Fs>;
}

export interface VerbInverse {
    verb: string;
    args: Record<string, unknown>;
}

export interface VerbApplyResult<R = unknown> {
    result: R;
    inverse: VerbInverse | null;
    summary: string;
}

export interface VerbModule<Fs extends readonly VerbFlag[] = readonly VerbFlag[], P = unknown, R = unknown> {
    meta: VerbMeta<Fs>;
    run?(ctx: VerbContext<Fs>): Promise<unknown>;
    plan?(ctx: VerbContext<Fs>): Promise<P>;
    apply?(ctx: VerbApplyContext<Fs, P>): Promise<VerbApplyResult<R>>;
}
