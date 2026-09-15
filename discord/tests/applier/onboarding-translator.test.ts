import { describe, expect, it } from "vitest";
import { translateOnboardingPayload } from "../../src/applier/onboarding-translator.ts";

const refMap = {
    roles: { verified: "R1", developer: "R2" },
    categories: { updates: "C1" },
    channels: { news: "CH1", rules: "CH2" },
    webhooks: {},
};

const state = {
    guild: { id: "G1" },
    roles: [],
    categories: [],
    channels: [],
};

describe("translateOnboardingPayload", () => {
    it("translates defaultChannels refs to ids", () => {
        const payload = { mode: 0, defaultChannels: ["news", "rules"], prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1", "CH2"]);
    });

    it("accepts defaultChannelIds as alternate input field", () => {
        const payload = { mode: 0, defaultChannelIds: ["news"], prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1"]);
    });

    it("translates prompt option channels + roles refs", () => {
        const payload = {
            mode: 0,
            defaultChannels: [],
            prompts: [
                {
                    title: "Why?",
                    type: 0,
                    options: [{ title: "Using", channels: ["news"], roles: ["verified"] }],
                },
            ],
        };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.prompts[0].options[0].channels).toEqual(["CH1"]);
        expect(out.prompts[0].options[0].roles).toEqual(["R1"]);
    });

    it("passes through raw snowflake ids unchanged", () => {
        const payload = { mode: 0, defaultChannels: ["9999999999999999999"], prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["9999999999999999999"]);
    });

    it("filters out unresolved refs (drops silently)", () => {
        const payload = { mode: 0, defaultChannels: ["news", "ghost"], prompts: [] };
        const out = translateOnboardingPayload(payload, refMap, state);
        expect(out.defaultChannels).toEqual(["CH1"]);
    });
});
