const VALID_COLOR_KEYS = ["default", "info", "success", "warning", "error"];

function objectOf(value: unknown, label: string, errors: string[]): object | null {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value !== "object") {
        errors.push(`${label} must be an object`);
        return null;
    }
    return value;
}

function field(source: object, key: string): unknown {
    return Reflect.get(source, key);
}

function requireText(source: object, key: string, label: string, errors: string[]): void {
    const value = field(source, key);
    if (typeof value !== "string" || value.length === 0) {
        errors.push(`${label}.${key} required (non-empty string)`);
    }
}

function optionalText(source: object, key: string, label: string, errors: string[]): void {
    const value = field(source, key);
    if (value !== undefined && typeof value !== "string") {
        errors.push(`${label}.${key} must be a string`);
    }
}

function validateColors(value: unknown, errors: string[]): void {
    const colors = objectOf(value, "brand.colors", errors);
    for (const [k, v] of Object.entries(colors ?? {})) {
        if (!VALID_COLOR_KEYS.includes(k)) {
            errors.push(`brand.colors.${k} not a valid key (allowed: ${VALID_COLOR_KEYS.join(", ")})`);
        }
        if (typeof v !== "number") {
            errors.push(`brand.colors.${k} must be a number (decimal RGB), got ${typeof v}`);
        }
    }
}

function validateFooter(value: unknown, errors: string[]): void {
    const footer = objectOf(value, "brand.footer", errors);
    if (footer) {
        requireText(footer, "text", "brand.footer", errors);
        optionalText(footer, "iconUrl", "brand.footer", errors);
    }
}

function validateAuthor(value: unknown, errors: string[]): void {
    const author = objectOf(value, "brand.author", errors);
    if (author) {
        requireText(author, "name", "brand.author", errors);
        optionalText(author, "iconUrl", "brand.author", errors);
        optionalText(author, "url", "brand.author", errors);
    }
}

export function validateBrand(value: unknown, errors: string[]): void {
    const brand = objectOf(value, "brand", errors);
    if (!brand) {
        return;
    }
    optionalText(brand, "name", "brand", errors);
    optionalText(brand, "thumbnailUrl", "brand", errors);
    validateColors(field(brand, "colors"), errors);
    validateFooter(field(brand, "footer"), errors);
    validateAuthor(field(brand, "author"), errors);
}
