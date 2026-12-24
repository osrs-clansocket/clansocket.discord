import { VALID_MODES } from "../constants/preset.constants.ts";

const MODES: readonly unknown[] = VALID_MODES;

export function validateMode(mode: unknown, errors: string[]): void {
    if (mode !== undefined && mode !== null && !MODES.includes(mode)) {
        errors.push(`mode must be one of ${VALID_MODES.join("|")}, got "${String(mode)}"`);
    }
}
