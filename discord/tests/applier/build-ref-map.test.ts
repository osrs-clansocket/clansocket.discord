import { describe, expect, it } from "vitest";
import { buildRefMap } from "../../src/applier/refs-bootstrap.ts";

const baseState = {
    categories: [{ id: "C1", name: "📢Updates" }],
    channels: [
        { id: "CH1", name: "🚀release-notes", parentId: "C1" },
        { id: "CH2", name: "📜rules-gate", parentId: null },
    ],
    guild: { id: "GUILD" },
    roles: [
        { id: "R1", name: "Admin" },
        { id: "R2", name: "User" },
    ],
    webhooks: [{ channelId: "CH1", id: "WH1", name: "github" }],
};

describe("buildRefMap", () => {
    it("seeds @everyone from guild id", () => {
        const map = buildRefMap({}, baseState, null);
        expect(map.roles["@everyone"]).toBe("GUILD");
    });

    it("config explicit id wins over persisted", () => {
        const config = { roles: [{ id: "CONFIG_WIN", name: "Admin", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "PERSISTED" }, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBe("CONFIG_WIN");
    });

    it("persisted populates refs without re-doing name lookup", () => {
        const config = { roles: [{ name: "AdminRenamed", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: { admin: "R1" }, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBe("R1");
    });

    it("bootstrap fires when persisted is null — seeds by name", () => {
        const config = {
            categories: [{ channels: [{ name: "🚀release-notes", ref: "news" }], name: "📢Updates", ref: "updates" }],
            roles: [{ name: "Admin", ref: "admin" }],
            rootChannels: [{ name: "📜rules-gate", ref: "rules" }],
        };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles.admin).toBe("R1");
        expect(map.categories.updates).toBe("C1");
        expect(map.channels.news).toBe("CH1");
        expect(map.channels.rules).toBe("CH2");
    });

    it("bootstrap does NOT fire when persisted is supplied (even if empty)", () => {
        const config = { roles: [{ name: "Admin", ref: "admin" }] };
        const persisted = { categories: {}, channels: {}, roles: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBeUndefined();
    });

    it("bootstrap skips entries that have an explicit id", () => {
        const config = { roles: [{ id: "EXPLICIT", name: "Admin", ref: "admin" }] };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles.admin).toBe("EXPLICIT");
    });

    it("webhook bootstrap requires persisted parent channel ref", () => {
        const config = { webhooks: [{ channel: "news", name: "github", ref: "gh" }] };
        const persisted = { categories: {}, channels: { news: "CH1" }, roles: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.webhooks.gh).toBe("WH1");
    });
});
