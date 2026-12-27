import { describe, expect, it } from "vitest";
import { detectFeedChannelsWithoutWebhook } from "../inspectors/audit.exposure.inspector.ts";
import { runAudit } from "../orchestrators/audit.orchestrator.ts";

const channel = (id: string) => ({
    id,
    name: `name-${id}`,
    overwrites: [],
    parentId: null,
    topic: null,
    type: "text",
});

const hook = (channelId: string | null) => ({ channelId, id: `hook-${channelId}`, name: "feed", type: 1 });

const state = {
    categories: [],
    channels: [channel("CH1"), channel("CH2"), channel("CH3")],
    guild: { id: "G1", name: "Guild" },
    roles: [],
};

const config = {
    categories: [
        {
            channels: [
                { id: "CH1", name: "name-CH1", ref: "one", type: "text", webhookExpected: true },
                { id: "CH2", name: "name-CH2", ref: "two", type: "text", webhookExpected: true },
                { id: "CH3", name: "name-CH3", ref: "three", type: "text" },
            ],
            name: "Cat",
            ref: "cat",
        },
    ],
};

const reported = (webhooks: ReturnType<typeof hook>[] | undefined) =>
    detectFeedChannelsWithoutWebhook({ ...state, webhooks }, config).map((finding) => finding.entityId);

describe("an audit over sections that were not read", () => {
    it("draws no finding from them and names no check over them", () => {
        const report = runAudit(state, "2026-12-27T00:00:00.000Z", { config });
        expect(report.checks).not.toContain("missing-automod");
        expect(report.checks).not.toContain("orphan-webhooks");
        expect(report.checks).toContain("missing-topics");
        expect(report.findings.map((finding) => finding.check)).not.toContain("missing-automod-spam");
    });

    it("names each check once every section was read", () => {
        const report = runAudit({ ...state, automod: [], invites: [], webhooks: [] }, "2026-12-27T00:00:00.000Z");
        expect(report.checks).toContain("missing-automod");
        expect(report.checks).toContain("unused-invites");
        expect(report.findings.map((finding) => finding.check)).toContain("missing-automod-spam");
    });
});

describe("detectFeedChannelsWithoutWebhook", () => {
    it("reports an expected feed channel that no webhook names", () => {
        expect(reported([hook("CH1"), hook("CH1"), hook(null)])).toEqual(["CH2"]);
    });

    it("reports each expected feed channel when there are no webhooks", () => {
        expect(reported([])).toEqual(["CH1", "CH2"]);
    });

    it("reports nothing over webhooks that were not read", () => {
        expect(reported(undefined)).toEqual([]);
    });

    it("passes when each expected channel has a webhook", () => {
        expect(reported([hook("CH2"), hook("CH1")])).toEqual([]);
    });
});
