import { VALID_MODES } from "../strings/preset-strings.ts";

const VALID_POLICY_VALUES = ["keep", "delete"];
const VALID_POLICY_KEYS = ["orphanRoles", "orphanChannels", "orphanCategories", "orphanWebhooks"];

export function validateMode(mode: any, errors: string[]): void {
    if (mode === undefined || mode === null) return;
    if (!VALID_MODES.includes(mode)) {
        errors.push(`mode must be one of ${VALID_MODES.join("|")}, got "${mode}"`);
    }
}

export function validatePolicy(policy: any, errors: string[]): void {
    if (policy === undefined || policy === null) return;
    if (typeof policy !== "object") {
        errors.push("policy must be an object");
        return;
    }
    for (const [k, v] of Object.entries(policy)) {
        if (!VALID_POLICY_KEYS.includes(k)) {
            errors.push(`policy.${k} is not a valid key (allowed: ${VALID_POLICY_KEYS.join(", ")})`);
        }
        if (!VALID_POLICY_VALUES.includes(v as string)) {
            errors.push(`policy.${k} must be 'keep' or 'delete', got "${v}"`);
        }
    }
}
