import { PermissionsBitField } from "discord.js";
import { isDigitsOnly } from "./validation-helpers.ts";

export function encodePermissions(input: any) {
    if (input === undefined || input === null || input === "") return 0n;
    if (typeof input === "bigint") return input;
    if (typeof input === "number") return BigInt(input);
    if (typeof input === "string" && isDigitsOnly(input)) return BigInt(input);
    const names = (Array.isArray(input) ? input : String(input).split(",")).map((n) => n.trim()).filter(Boolean);
    const flags = PermissionsBitField.Flags;
    let result = 0n;
    const unknown = [];
    for (const name of names) {
        const value = flags[name];
        if (value === undefined) {
            unknown.push(name);
        } else {
            result |= value;
        }
    }
    if (unknown.length) {
        const valid = Object.keys(flags).sort().join(", ");
        throw new Error(`unknown permission(s): ${unknown.join(", ")}. valid: ${valid}`);
    }
    return result;
}

export function decodePermissions(bitfield) {
    const bf = new PermissionsBitField(bitfield);
    return bf.toArray();
}

export function listPermissionNames() {
    return Object.keys(PermissionsBitField.Flags).sort();
}
