const HEX_LEN = 7;
const HASH = "#";
const HEX_CHARACTERS = "0123456789abcdefABCDEF";

export function isHexColor(value: string): value is `#${string}` {
    if (typeof value !== "string" || value.length !== HEX_LEN || !value.startsWith(HASH)) {
        return false;
    }
    return value
        .slice(1)
        .split("")
        .every((c) => HEX_CHARACTERS.includes(c));
}
