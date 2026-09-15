import { SNAPSHOT_DEFAULT_SLUG_FALLBACK } from "../strings/preset-strings.ts";

function isAsciiLowercase(c: number): boolean {
    return c >= 0x61 && c <= 0x7a;
}

function isAsciiDigit(c: number): boolean {
    return c >= 0x30 && c <= 0x39;
}

function isAsciiUppercase(c: number): boolean {
    return c >= 0x41 && c <= 0x5a;
}

function stripLeadingNonAscii(name: string): string {
    let i = 0;
    while (i < name.length && name.charCodeAt(i) > 127) i++;
    return name.slice(i);
}

function slugifyChar(c: number): string | null {
    if (isAsciiLowercase(c) || isAsciiDigit(c)) return String.fromCharCode(c);
    if (isAsciiUppercase(c)) return String.fromCharCode(c + 32);
    return null;
}

export function slugify(name: string): string {
    const stripped = stripLeadingNonAscii(name);
    let out = "";
    let lastWasDash = false;
    for (let i = 0; i < stripped.length; i++) {
        const c = stripped.charCodeAt(i);
        const ch = slugifyChar(c);
        if (ch) {
            out += ch;
            lastWasDash = false;
        } else if (out.length > 0 && !lastWasDash) {
            out += "-";
            lastWasDash = true;
        }
    }
    while (out.endsWith("-")) out = out.slice(0, -1);
    return out || SNAPSHOT_DEFAULT_SLUG_FALLBACK;
}

export function uniqueSlug(base: string, taken: Set<string>): string {
    if (!taken.has(base)) {
        taken.add(base);
        return base;
    }
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    const slug = `${base}-${n}`;
    taken.add(slug);
    return slug;
}
