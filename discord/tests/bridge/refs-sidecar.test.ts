import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readRefs, writeRefs, pruneRefs, refsLocation } from "../../src/bridge/refs-sidecar.ts";

let dir: string;

beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "csd-refs-test-"));
});

afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

describe("refs-sidecar", () => {
    it("readRefs returns null when file is absent", () => {
        expect(readRefs({ dir })).toBeNull();
    });

    it("writeRefs then readRefs round-trips the map", () => {
        const refs = {
            roles: { admin: "111", user: "222" },
            categories: { meta: "333" },
            channels: { general: "444" },
            webhooks: { gh: "555" },
        };
        writeRefs(refs, { dir });
        expect(readRefs({ dir })).toEqual(refs);
    });

    it("readRefs fills in empty maps when keys are missing", () => {
        const path = refsLocation({ dir });
        writeFileSync(path, JSON.stringify({ roles: { x: "1" } }), "utf8");
        const refs = readRefs({ dir });
        expect(refs).toEqual({ roles: { x: "1" }, categories: {}, channels: {}, webhooks: {} });
    });

    it("pruneRefs drops ref→id pairs whose id no longer exists live", () => {
        const refs = {
            roles: { admin: "111", gone: "999" },
            categories: { meta: "333" },
            channels: { general: "444" },
            webhooks: { gh: "555" },
        };
        const live = {
            roles: [{ id: "111" }],
            categories: [{ id: "333" }],
            channels: [{ id: "444" }],
            webhooks: [{ id: "555" }],
        };
        const pruned = pruneRefs(refs, live);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.categories).toEqual({ meta: "333" });
        expect(pruned.channels).toEqual({ general: "444" });
        expect(pruned.webhooks).toEqual({ gh: "555" });
    });

    it("pruneRefs keeps live ids unchanged", () => {
        const refs = {
            roles: { admin: "111" },
            categories: {},
            channels: { general: "444" },
            webhooks: {},
        };
        const live = {
            roles: [{ id: "111" }, { id: "888" }],
            categories: [],
            channels: [{ id: "444" }],
            webhooks: [],
        };
        const pruned = pruneRefs(refs, live);
        expect(pruned.roles).toEqual({ admin: "111" });
        expect(pruned.channels).toEqual({ general: "444" });
    });

    it("refsLocation returns the absolute path to .csd-refs.json in cwd", () => {
        const loc = refsLocation({ dir });
        expect(loc.endsWith(".csd-refs.json")).toBe(true);
        expect(loc.startsWith(dir)).toBe(true);
    });

    it("writeRefs creates the file at the resolved path", () => {
        writeRefs({ roles: {}, categories: {}, channels: {}, webhooks: {} }, { dir });
        expect(existsSync(refsLocation({ dir }))).toBe(true);
    });
});
