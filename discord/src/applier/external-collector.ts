export function collectExternalIds(config: any): Set<string> {
    const set = new Set<string>();
    const visit = (entry: any) => {
        if (entry?._external === true && entry.id) set.add(entry.id);
    };
    for (const r of config.roles ?? []) visit(r);
    for (const c of config.categories ?? []) {
        visit(c);
        for (const ch of c.channels ?? []) visit(ch);
    }
    for (const ch of config.rootChannels ?? []) visit(ch);
    for (const w of config.webhooks ?? []) visit(w);
    return set;
}
