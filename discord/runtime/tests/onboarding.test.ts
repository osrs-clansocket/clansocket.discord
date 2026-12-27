import { describe, expect, it } from "vitest";
import command from "../commands/onboarding.command.ts";

type Planned = Parameters<NonNullable<typeof command.plan>>[0];
type Applied = Parameters<NonNullable<typeof command.apply>>[0];

const answer = { description: "notes", emoji: "💡", id: "O1", title: "Using" };
const prompt = { id: "P1", inOnboarding: true, required: true, singleSelect: false, title: "Why?", type: 0 };

const live = {
    defaultChannels: new Map([["CH2", {}]]),
    enabled: true,
    mode: 1,
    prompts: new Map([
        [
            "P1",
            {
                ...prompt,
                options: new Map([
                    ["O1", { ...answer, channels: new Map([["CH1", {}]]), roles: new Map([["R1", {}]]) }],
                ]),
            },
        ],
    ]),
};

const standing = {
    defaultChannels: ["CH2"],
    enabled: true,
    mode: 1,
    prompts: [{ ...prompt, options: [{ ...answer, channels: ["CH1"], roles: ["R1"] }] }],
};

const serverWith = function serverWith(onboarding: object) {
    const sent: unknown[] = [];
    const guild = {
        editOnboarding: async (payload: unknown) => {
            await Promise.resolve();
            sent.push(payload);
        },
        fetchOnboarding: async () =>
            onboarding instanceof Error ? Promise.reject(onboarding) : Promise.resolve(onboarding),
    };
    const bridge = { getGuild: async () => Promise.resolve(guild) };
    const planned = async (payload: object) =>
        command.plan?.({ bridge, flags: { payload: JSON.stringify(payload) } } as unknown as Planned);
    const applied = async (plan: unknown) => command.apply?.({ bridge, flags: {}, plan } as unknown as Applied);
    return { applied, planned, sent };
};

describe("guild:onboarding", () => {
    it("restores every part of the former guided start from its prior record", async () => {
        const { applied, planned, sent } = serverWith(live);
        const change = await planned({ enabled: false, prompts: [] });
        await applied(await planned(change?.priorConfig ?? {}));
        expect(sent).toEqual([standing]);
    });

    it("sends default channels a file names by id", async () => {
        const { applied, planned, sent } = serverWith(live);
        await applied(await planned({ defaultChannelIds: ["CH9"], mode: 0 }));
        expect(sent).toEqual([{ defaultChannels: ["CH9"], mode: 0 }]);
    });

    it("plans no change while the present guided start cannot be read", async () => {
        const { planned, sent } = serverWith(new Error("refused"));
        await expect(planned({ mode: 0 })).rejects.toThrow("refused");
        expect(sent).toEqual([]);
    });
});
