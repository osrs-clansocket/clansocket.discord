import { PermissionsBitField, type PermissionResolvable } from "discord.js";
import { isDigitsOnly } from "../predicates/snowflake.predicate.ts";
import type { PermissionList } from "../types/preset.types.ts";

const FLAG_VALUES = new Map<string, bigint>(Object.entries(PermissionsBitField.Flags));
const NO_PERMISSIONS = BigInt(0);

export type PermissionInput = PermissionList | bigint | number | null | undefined;

function namesOf(input: PermissionList): string[] {
    return (Array.isArray(input) ? input : String(input).split(",")).map((n) => n.trim()).filter(Boolean);
}

function encodedNames(names: string[]): bigint {
    const unknown = names.filter((name) => !FLAG_VALUES.has(name));
    if (unknown.length) {
        const valid = [...FLAG_VALUES.keys()].sort().join(", ");
        throw new Error(`unknown permission(s): ${unknown.join(", ")}. valid: ${valid}`);
    }
    return names.reduce((bits, name) => bits | (FLAG_VALUES.get(name) ?? NO_PERMISSIONS), NO_PERMISSIONS);
}

export function encodePermissions(input: PermissionInput): bigint {
    if (input === undefined || input === null || input === "") {
        return NO_PERMISSIONS;
    }
    if (typeof input === "bigint") {
        return input;
    }
    if (typeof input === "number" || (typeof input === "string" && isDigitsOnly(input))) {
        return BigInt(input);
    }
    return encodedNames(namesOf(input));
}

export function decodePermissions(bitfield: PermissionResolvable) {
    return new PermissionsBitField(bitfield).toArray();
}

export function listPermissionNames() {
    return [...FLAG_VALUES.keys()].sort();
}
