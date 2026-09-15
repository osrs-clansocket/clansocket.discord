const VALID_COLOR_KEYS = ["default", "info", "success", "warning", "error"];

function validateColors(colors: any, errors: string[]): void {
    if (colors === undefined || colors === null) return;
    if (typeof colors !== "object") {
        errors.push("brand.colors must be an object");
        return;
    }
    for (const [k, v] of Object.entries(colors)) {
        if (!VALID_COLOR_KEYS.includes(k)) {
            errors.push(`brand.colors.${k} not a valid key (allowed: ${VALID_COLOR_KEYS.join(", ")})`);
        }
        if (typeof v !== "number") {
            errors.push(`brand.colors.${k} must be a number (decimal RGB), got ${typeof v}`);
        }
    }
}

function validateFooter(footer: any, errors: string[]): void {
    if (footer === undefined || footer === null) return;
    if (typeof footer !== "object") {
        errors.push("brand.footer must be an object");
        return;
    }
    if (typeof footer.text !== "string" || footer.text.length === 0) {
        errors.push("brand.footer.text required (non-empty string)");
    }
    if (footer.iconUrl !== undefined && typeof footer.iconUrl !== "string") {
        errors.push("brand.footer.iconUrl must be a string");
    }
}

function validateAuthor(author: any, errors: string[]): void {
    if (author === undefined || author === null) return;
    if (typeof author !== "object") {
        errors.push("brand.author must be an object");
        return;
    }
    if (typeof author.name !== "string" || author.name.length === 0) {
        errors.push("brand.author.name required (non-empty string)");
    }
    if (author.iconUrl !== undefined && typeof author.iconUrl !== "string") {
        errors.push("brand.author.iconUrl must be a string");
    }
    if (author.url !== undefined && typeof author.url !== "string") {
        errors.push("brand.author.url must be a string");
    }
}

export function validateBrand(brand: any, errors: string[]): void {
    if (brand === undefined || brand === null) return;
    if (typeof brand !== "object") {
        errors.push("brand must be an object");
        return;
    }
    if (brand.name !== undefined && typeof brand.name !== "string") {
        errors.push("brand.name must be a string");
    }
    if (brand.thumbnailUrl !== undefined && typeof brand.thumbnailUrl !== "string") {
        errors.push("brand.thumbnailUrl must be a string");
    }
    validateColors(brand.colors, errors);
    validateFooter(brand.footer, errors);
    validateAuthor(brand.author, errors);
}
