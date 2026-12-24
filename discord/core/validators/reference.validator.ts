import type {
    ConfigCategory,
    ConfigEntity,
    ConfigMessage,
    ConfigPermission,
    GuildConfig,
    PatchEntryMarker,
    RefMap,
} from "../types/preset.types.ts";

const PATCH_UNRESOLVED_REF_PREFIX = "unresolved ref in patch";
const PATCH_NEW_REF_ALREADY_EXISTS_PREFIX = "_new ref already exists in persisted refs";

interface PatchValidationResult {
    valid: boolean;
    errors: string[];
}

function validateEntityList(
    list: (ConfigEntity & PatchEntryMarker)[] | undefined,
    label: string,
    persistedKind: Record<string, string>,
    errors: string[],
): void {
    for (const entry of (list ?? []).filter((e) => e.ref)) {
        const isNew = entry._new === true;
        const alreadyPersisted = persistedKind[entry.ref] !== undefined;
        if (isNew && alreadyPersisted) {
            errors.push(`${PATCH_NEW_REF_ALREADY_EXISTS_PREFIX}: ${label}.${entry.ref}`);
        } else if (!isNew && !alreadyPersisted) {
            errors.push(`${PATCH_UNRESOLVED_REF_PREFIX}: ${label}.${entry.ref}`);
        }
    }
}

function validateChildChannels(categories: ConfigCategory[] | undefined, persisted: RefMap, errors: string[]): void {
    for (const c of categories ?? []) {
        validateEntityList(c.channels, `categories[${c.ref}].channels`, persisted.channels, errors);
    }
}

function validatePermissions(permissions: ConfigPermission[] | undefined, persisted: RefMap, errors: string[]): void {
    for (const p of permissions ?? []) {
        if (p.role && p.role !== "@everyone" && !persisted.roles[p.role]) {
            errors.push(`${PATCH_UNRESOLVED_REF_PREFIX}: permissions.role ${p.role}`);
        }
        if (p.channel && !persisted.channels[p.channel] && !persisted.categories[p.channel]) {
            errors.push(`${PATCH_UNRESOLVED_REF_PREFIX}: permissions.channel ${p.channel}`);
        }
    }
}

function validateMessages(messages: ConfigMessage[] | undefined, persisted: RefMap, errors: string[]): void {
    for (const m of messages ?? []) {
        if (m.channel && !persisted.channels[m.channel]) {
            errors.push(`${PATCH_UNRESOLVED_REF_PREFIX}: messages.channel ${m.channel}`);
        }
    }
}

export function validatePatchConfig(config: GuildConfig, persisted: RefMap | null): PatchValidationResult {
    const errors: string[] = [];
    const refs: RefMap = persisted ?? { roles: {}, categories: {}, channels: {}, webhooks: {} };
    validateEntityList(config.roles, "roles", refs.roles, errors);
    validateEntityList(config.categories, "categories", refs.categories, errors);
    validateChildChannels(config.categories, refs, errors);
    validateEntityList(config.rootChannels, "rootChannels", refs.channels, errors);
    validateEntityList(config.webhooks, "webhooks", refs.webhooks, errors);
    validatePermissions(config.permissions, refs, errors);
    validateMessages(config.messages, refs, errors);
    return { valid: errors.length === 0, errors };
}
