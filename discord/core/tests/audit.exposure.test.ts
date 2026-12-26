import { describe, expect, it } from "vitest";
import { detectFeedChannelsWithoutWebhook } from "../inspectors/audit.exposure.inspector.ts";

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

describe("detectFeedChannelsWithoutWebhook", () => {
    it("reports an expected feed channel that no webhook names", () => {
        expect(reported([hook("CH1"), hook("CH1"), hook(null)])).toEqual(["CH2"]);
    });

    it("reports each expected feed channel when the webhooks were not read or are none", () => {
        expect(reported(undefined)).toEqual(["CH1", "CH2"]);
        expect(reported([])).toEqual(["CH1", "CH2"]);
    });

    it("passes when each expected channel has a webhook", () => {
        expect(reported([hook("CH2"), hook("CH1")])).toEqual([]);
    });
});
