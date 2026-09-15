export { createBridge } from "./bridge/create-bridge.ts";
export { resolveConfig, VALID_POSTURES } from "./bridge/config-resolver.ts";
export { encodePermissions, decodePermissions, listPermissionNames } from "./bridge/permissions-encoder.ts";
export { journalAppend, readJournal, readLastUndoable, journalLocation } from "./bridge/mutation-journal.ts";
export { auditPost } from "./bridge/audit-poster.ts";
export type { AuditPayload } from "./types/audit-types.ts";
export { readRefs, writeRefs, pruneRefs, refsLocation } from "./bridge/refs-sidecar.ts";
export type { RefMap, Mode, Policy, Orphan, PatchEntryMarker } from "./types/preset-types.ts";
export { defineVerb, getVerb, listVerbs, getVerbRegistry } from "./bridge/verb-registry.ts";
export { defineHandler, getHandler, listHandlers, getHandlerRegistry } from "./bridge/handler-registry.ts";
export type {
    VerbModule,
    VerbMeta,
    VerbFlag,
    VerbContext,
    VerbApplyContext,
    VerbApplyResult,
} from "./types/verb-types.ts";
export type { HandlerModule, HandlerMeta, HandlerContext, HandlerResult } from "./types/handler-types.ts";

export async function loadVerbs(): Promise<void> {
    await import("./commands/_barrel.ts");
}
