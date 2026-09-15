const MOD_KEYWORDS = ["admin", "moderator", "mod", "staff", "owner", "founder", "management", "deputy", "trial"];
const BOT_META_SUBSTRINGS = ["bot", "bots", "3rd party"];

export function isKnownModRole(name: string): boolean {
    const lower = name.toLowerCase();
    return MOD_KEYWORDS.some((k) => lower.includes(k));
}

export function isBotMetaRole(name: string): boolean {
    const lower = name.toLowerCase();
    return BOT_META_SUBSTRINGS.some((s) => lower.includes(s));
}

export function isOwnerRole(role: any, guildName: string, maxPosition: number): boolean {
    if (role.name.toLowerCase() === guildName.toLowerCase()) return true;
    if (role.position === maxPosition && role.permissions.names.includes("Administrator")) return true;
    return false;
}

export function maxNonManagedPosition(roles: any[]): number {
    return Math.max(0, ...roles.filter((r) => !r.managed && r.name !== "@everyone").map((r) => r.position));
}

export function slugify(name: string): string {
    let i = 0;
    while (i < name.length && name.charCodeAt(i) > 127) i++;
    let out = "";
    let dash = false;
    for (let j = i; j < name.length; j++) {
        const c = name.charCodeAt(j);
        if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
            out += name[j];
            dash = false;
        } else if (c >= 65 && c <= 90) {
            out += String.fromCharCode(c + 32);
            dash = false;
        } else if (out.length > 0 && !dash) {
            out += "-";
            dash = true;
        }
    }
    while (out.endsWith("-")) out = out.slice(0, -1);
    return out;
}

export function findChannelById(channels: any[], id: string | null | undefined): any | null {
    if (!id) return null;
    return channels.find((c) => c.id === id) ?? null;
}

export function collectCategoryHintMap(config: any): Map<string, any> {
    const out = new Map<string, any>();
    if (!config?.categories) return out;
    for (const c of config.categories) {
        if (c.id) out.set(c.id, c);
    }
    return out;
}

export function collectChannelHintMap(config: any): Map<string, any> {
    const out = new Map<string, any>();
    if (!config?.categories) return out;
    for (const cat of config.categories) {
        for (const ch of cat.channels ?? []) {
            if (ch.id) out.set(ch.id, ch);
        }
    }
    for (const ch of config?.rootChannels ?? []) {
        if (ch.id) out.set(ch.id, ch);
    }
    return out;
}
