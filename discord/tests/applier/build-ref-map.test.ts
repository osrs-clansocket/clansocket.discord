import { describe, expect, it } from "vitest";
import { buildRefMap } from "../../src/applier/refs-bootstrap.ts";

const baseState = {
    guild: { id: "GUILD" },
    roles: [
        { id: "R1", name: "Admin" },
        { id: "R2", name: "User" },
    ],
    categories: [{ id: "C1", name: "📢Updates" }],
    channels: [
        { id: "CH1", name: "🚀release-notes", parentId: "C1" },
        { id: "CH2", name: "📜rules-gate", parentId: null },
    ],
    webhooks: [{ id: "WH1", name: "github", channelId: "CH1" }],
};

describe("buildRefMap", () => {
    it("seeds @everyone from guild id", () => {
        const map = buildRefMap({}, baseState, null);
        expect(map.roles["@everyone"]).toBe("GUILD");
    });

    it("config explicit id wins over persisted", () => {
        const config = { roles: [{ ref: "admin", name: "Admin", id: "CONFIG_WIN" }] };
        const persisted = { roles: { admin: "PERSISTED" }, categories: {}, channels: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBe("CONFIG_WIN");
    });

    it("persisted populates refs without re-doing name lookup", () => {
        const config = { roles: [{ ref: "admin", name: "AdminRenamed" }] };
        const persisted = { roles: { admin: "R1" }, categories: {}, channels: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBe("R1");
    });

    it("bootstrap fires when persisted is null — seeds by name", () => {
        const config = {
            roles: [{ ref: "admin", name: "Admin" }],
            categories: [
                {
                    ref: "updates",
                    name: "📢Updates",
                    channels: [{ ref: "news", name: "🚀release-notes" }],
                },
            ],
            rootChannels: [{ ref: "rules", name: "📜rules-gate" }],
        };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles.admin).toBe("R1");
        expect(map.categories.updates).toBe("C1");
        expect(map.channels.news).toBe("CH1");
        expect(map.channels.rules).toBe("CH2");
    });

    it("bootstrap does NOT fire when persisted is supplied (even if empty)", () => {
        const config = { roles: [{ ref: "admin", name: "Admin" }] };
        const persisted = { roles: {}, categories: {}, channels: {}, webhooks: {} };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.roles.admin).toBeUndefined();
    });

    it("bootstrap skips entries that have an explicit id", () => {
        const config = { roles: [{ ref: "admin", name: "Admin", id: "EXPLICIT" }] };
        const map = buildRefMap(config, baseState, null);
        expect(map.roles.admin).toBe("EXPLICIT");
    });

    it("webhook bootstrap requires persisted parent channel ref", () => {
        const config = {
            webhooks: [{ ref: "gh", name: "github", channel: "news" }],
        };
        const persisted = {
            roles: {},
            categories: {},
            channels: { news: "CH1" },
            webhooks: {},
        };
        const map = buildRefMap(config, baseState, persisted);
        expect(map.webhooks.gh).toBe("WH1");
    });
});
