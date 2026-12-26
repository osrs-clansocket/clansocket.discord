import { describe, expect, it } from "vitest";
import { translateOnboardingPayload } from "../resolvers/onboarding.resolver.ts";
import { sameOnboarding } from "../rules/onboarding.rule.ts";
import type { ConfigOnboarding } from "../types/preset.types.ts";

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

const live = {
    defaultChannelIds: ["CH1", "CH2"],
    enabled: true,
    mode: 0,
    prompts: [
        {
            id: "P1",
            inOnboarding: true,
            options: [
                { channelIds: ["CH1"], description: null, emoji: null, id: "O1", roleIds: ["R1"], title: "Using" },
            ],
            required: false,
            singleSelect: true,
            title: "Why?",
            type: 0,
        },
    ],
};

const answer = { channels: ["news"], roles: ["verified"], title: "Using" };
const declared = {
    defaultChannels: ["rules", "news"],
    enabled: true,
    mode: 0,
    prompts: [{ options: [answer], title: "Why?", type: 0 }],
};
const answered = (change: object) => ({
    ...declared,
    prompts: [{ options: [{ ...answer, ...change }], title: "Why?", type: 0 }],
});

const same = (payload: ConfigOnboarding) => sameOnboarding(translateOnboardingPayload(payload, refMap, state), live);

describe("sameOnboarding", () => {
    it("takes equal content in another channel order for the same", () => {
        expect(same(declared)).toBe(true);
    });

    it.each([
        ["the switch", { ...declared, enabled: false }],
        ["a default channel", { ...declared, defaultChannels: ["news", "9999999999999999999"] }],
        ["a prompt's title", { ...declared, prompts: [{ options: [answer], title: "Who?", type: 0 }] }],
        ["an answer's title", answered({ title: "Building" })],
        ["an answer's description", answered({ description: "new" })],
        ["an answer's role", answered({ roles: ["developer"] })],
        ["an answer's channel", answered({ channels: ["rules"] })],
    ])("sees a change of %s in equal number", (_part, payload) => {
        expect(same(payload)).toBe(false);
    });
});
