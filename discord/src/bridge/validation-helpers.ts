const SNOWFLAKE_MIN_LEN = 17;
const SNOWFLAKE_MAX_LEN = 20;
const HEX_LEN = 7;
const ZERO = 48;
const NINE = 57;
const LOWER_A = 97;
const LOWER_F = 102;
const UPPER_A = 65;
const UPPER_F = 70;
const HASH = 35;

function isDigit(charCode: number): boolean {
    return charCode >= ZERO && charCode <= NINE;
}

function isHexChar(charCode: number): boolean {
    if (isDigit(charCode)) return true;
    if (charCode >= LOWER_A && charCode <= LOWER_F) return true;
    if (charCode >= UPPER_A && charCode <= UPPER_F) return true;
    return false;
}

export function isSnowflake(value: string): boolean {
    if (typeof value !== "string") return false;
    if (value.length < SNOWFLAKE_MIN_LEN || value.length > SNOWFLAKE_MAX_LEN) return false;
    for (let i = 0; i < value.length; i++) {
        if (!isDigit(value.charCodeAt(i))) return false;
    }
    return true;
}

export function isDigitsOnly(value: string): boolean {
    if (typeof value !== "string" || value.length === 0) return false;
    for (let i = 0; i < value.length; i++) {
        if (!isDigit(value.charCodeAt(i))) return false;
    }
    return true;
}

export function isHexColor(value: string): boolean {
    if (typeof value !== "string") return false;
    if (value.length !== HEX_LEN) return false;
    if (value.charCodeAt(0) !== HASH) return false;
    for (let i = 1; i < value.length; i++) {
        if (!isHexChar(value.charCodeAt(i))) return false;
    }
    return true;
}
