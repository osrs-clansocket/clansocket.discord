const SNOWFLAKE_MIN_LEN = 17;
const SNOWFLAKE_MAX_LEN = 20;
const DIGITS = "0123456789";

export function isSnowflake(value: unknown): boolean {
    if (typeof value !== "string" || value.length < SNOWFLAKE_MIN_LEN || value.length > SNOWFLAKE_MAX_LEN) {
        return false;
    }
    return isDigitsOnly(value);
}

export function isDigitsOnly(value: unknown): boolean {
    if (typeof value !== "string" || value.length === 0) {
        return false;
    }
    return value.split("").every((c) => DIGITS.includes(c));
}
