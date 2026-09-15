import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BrandConfig } from "../types/preset-types.ts";

const DEFAULT_CONFIG_CANDIDATES = ["discord-server.json", "brand.json"];

function tryRead(path: string): BrandConfig | null {
    if (!existsSync(path)) return null;
    try {
        const raw = JSON.parse(readFileSync(path, "utf8"));
        if (raw?.brand && typeof raw.brand === "object") return raw.brand as BrandConfig;
        if (raw?.colors || raw?.footer || raw?.author) return raw as BrandConfig;
        return null;
    } catch {
        return null;
    }
}

export function loadBrand(opts: { path?: string; cwd?: string } = {}): BrandConfig | null {
    const cwd = opts.cwd ?? process.cwd();
    if (opts.path) return tryRead(resolve(cwd, opts.path));
    for (const candidate of DEFAULT_CONFIG_CANDIDATES) {
        const brand = tryRead(resolve(cwd, candidate));
        if (brand) return brand;
    }
    return null;
}
