export const SNAPSHOT_DEFAULT_SLUG_FALLBACK = "entity";
export const PATCH_GATE_MODE_PATCH = "patch verb requires mode: 'patch' in config";
export const PATCH_UNRESOLVED_REF_PREFIX = "unresolved ref in patch";
export const PATCH_NEW_REF_ALREADY_EXISTS_PREFIX = "_new ref already exists in persisted refs";
export const PRESET_GATE_MODE_PRESET = "preset:swap requires mode: 'preset' in config";
export const PRESET_GATE_ALLOW_DESTRUCTIVE = "preset:swap requires --allowDestructive (orphan auto-delete is on)";
export const APPLY_REFUSES_PRESET = "apply verb refuses mode: 'preset' — use preset:swap";
export const VALID_MODES = ["preset", "patch", "legacy"];
