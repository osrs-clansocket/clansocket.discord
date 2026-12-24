import type { VerbFlag, VerbModule } from "../types/verb.types.ts";

const VERBS = new Map<string, VerbModule>();

export function defineVerb<const Fs extends readonly VerbFlag[] = [], P = unknown, R = unknown>(
    mod: VerbModule<Fs, P, R>,
): VerbModule<Fs, P, R> {
    if (!mod.meta?.name) {
        throw new Error("defineVerb: meta.name required");
    }
    if (mod.meta.destructive && (!mod.plan || !mod.apply)) {
        throw new Error(`defineVerb: destructive verb ${mod.meta.name} must export plan() and apply()`);
    }
    if (!mod.meta.destructive && !mod.run) {
        throw new Error(`defineVerb: read-only verb ${mod.meta.name} must export run()`);
    }
    if (VERBS.has(mod.meta.name)) {
        throw new Error(`defineVerb: verb ${mod.meta.name} already registered`);
    }
    VERBS.set(mod.meta.name, mod);
    return mod;
}

export function getVerb(name: string): VerbModule | undefined {
    return VERBS.get(name);
}

export function listVerbs(): VerbModule[] {
    return [...VERBS.values()];
}

export function getVerbRegistry(): Map<string, VerbModule> {
    return VERBS;
}
