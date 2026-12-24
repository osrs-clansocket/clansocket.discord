import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BrandConfig } from "../../core/types/brand.types.ts";

const DEFAULT_CONFIG_CANDIDATES = ["guild.declaration.json", "core/declarations/guild.declaration.json", "brand.json"];

type BrandSource = BrandConfig & { brand?: BrandConfig | null };

function brandOf(raw: BrandSource | null): BrandConfig | null {
    if (raw?.brand && typeof raw.brand === "object") {
        return raw.brand;
    }
    return raw?.colors || raw?.footer || raw?.author ? raw : null;
}

function tryRead(path: string): BrandConfig | null {
    if (!existsSync(path)) {
        return null;
    }
    try {
        const raw: BrandSource | null = JSON.parse(readFileSync(path, "utf8"));
        return brandOf(raw);
    } catch {
        return null;
    }
}

export function loadBrand(opts: { path?: string; cwd?: string } = {}): BrandConfig | null {
    const cwd = opts.cwd ?? process.cwd();
    if (opts.path) {
        return tryRead(resolve(cwd, opts.path));
    }
    for (const candidate of DEFAULT_CONFIG_CANDIDATES) {
        const brand = tryRead(resolve(cwd, candidate));
        if (brand) {
            return brand;
        }
    }
    return null;
}
