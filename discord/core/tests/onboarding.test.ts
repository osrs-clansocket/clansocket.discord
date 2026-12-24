import { describe, expect, it } from "vitest";
import { translateOnboardingPayload } from "../resolvers/onboarding.resolver.ts";

const refMap = {
    categories: { updates: "C1" },
    channels: { news: "CH1", rules: "CH2" },
    roles: { developer: "R2", verified: "R1" },
    webhooks: {},
};

const state = { categories: [], channels: [], guild: { id: "G1" }, roles: [] };

describe("translateOnboardingPayload default channels", () => {
    it("translates defaultChannels refs to ids", () => {
        const payload = { defaultChannels: ["news", "rules"], mode: 0, prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1", "CH2"]);
    });

    it("accepts defaultChannelIds as alternate input field", () => {
        const payload = { defaultChannelIds: ["news"], mode: 0, prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1"]);
    });

    it("passes through raw snowflake ids unchanged", () => {
        const payload = { defaultChannels: ["9999999999999999999"], mode: 0, prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["9999999999999999999"]);
    });

    it("filters out unresolved refs (drops silently)", () => {
        const payload = { defaultChannels: ["news", "ghost"], mode: 0, prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1"]);
    });
});

describe("translateOnboardingPayload prompts", () => {
    it("translates prompt option channels + roles refs", () => {
        const payload = {
            defaultChannels: [],
            mode: 0,
            prompts: [
                { options: [{ channels: ["news"], roles: ["verified"], title: "Using" }], title: "Why?", type: 0 },
            ],
        };
        const option = translateOnboardingPayload(payload, refMap, state).prompts[0]?.options?.[0];
        expect(option?.channels).toEqual(["CH1"]);
        expect(option?.roles).toEqual(["R1"]);
    });
});
