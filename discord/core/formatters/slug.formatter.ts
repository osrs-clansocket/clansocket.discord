const SLUG_FALLBACK = "entity";
const SLUG_CHARACTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
const UPPER_CHARACTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function slugifyChar(c: string): string | null {
    if (SLUG_CHARACTERS.includes(c)) {
        return c;
    }
    return UPPER_CHARACTERS.includes(c) ? c.toLowerCase() : null;
}

export function slugBody(name: string): string {
    let out = "";
    let lastWasDash = false;
    for (const unit of name.split("")) {
        const ch = slugifyChar(unit);
        if (ch) {
            out += ch;
            lastWasDash = false;
        } else if (out.length > 0 && !lastWasDash) {
            out += "-";
            lastWasDash = true;
        }
    }
    while (out.endsWith("-")) {
        out = out.slice(0, -1);
    }
    return out;
}

export function slugify(name: string): string {
    return slugBody(name) || SLUG_FALLBACK;
}

export function uniqueSlug(base: string, taken: Set<string>): string {
    if (!taken.has(base)) {
        taken.add(base);
        return base;
    }
    let n = 2;
    while (taken.has(`${base}-${n}`)) {
        n++;
    }
    const slug = `${base}-${n}`;
    taken.add(slug);
    return slug;
}
