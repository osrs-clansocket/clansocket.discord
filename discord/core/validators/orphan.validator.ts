import { POLICY_KEYS, POLICY_VALUES } from "../constants/orphan.constants.ts";

const KEYS: readonly string[] = POLICY_KEYS;
const VALUES: readonly unknown[] = POLICY_VALUES;

export function validatePolicy(policy: unknown, errors: string[]): void {
    if (policy === undefined || policy === null) {
        return;
    }
    if (typeof policy !== "object") {
        errors.push("policy must be an object");
        return;
    }
    for (const [k, v] of Object.entries(policy)) {
        if (!KEYS.includes(k)) {
            errors.push(`policy.${k} is not a valid key (allowed: ${POLICY_KEYS.join(", ")})`);
        }
        if (!VALUES.includes(v)) {
            errors.push(`policy.${k} must be 'keep' or 'delete', got "${String(v)}"`);
        }
    }
}
