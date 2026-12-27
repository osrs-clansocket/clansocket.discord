import { describe, expect, it } from "vitest";
import { deletesOf, guildApply, guildPatch } from "../commands/guild.difference.command.ts";
import { destructionOf, presetSwap } from "../commands/preset.command.ts";
import type { Diff } from "../../core/types/difference.types.ts";

type Applied = Parameters<NonNullable<typeof guildApply.apply>>[0];

const REACHED = "the server was reached";
const NEWS = { id: "C1", name: "news" };
const RAIDS = { id: "C2", name: "raids" };
const LOSING = {
    delete: {
        channels: [NEWS],
        categories: [{ id: "K1", name: "old", children: [NEWS, RAIDS] }],
        roles: [{ id: "R1", name: "member" }],
        webhooks: [{ id: "WH1", name: "stale" }],
    },
};

const planOf = (channels: (typeof NEWS)[]) => ({
    action: "apply config",
    opCount: { total: 1 },
    refMap: { categories: {}, channels: {}, roles: {}, webhooks: {} },
    diff: { delete: { channels, categories: [], roles: [], webhooks: [] } },
});

const callOf = (channels: (typeof NEWS)[], deletes: string | undefined, posture = "strict") => ({
    bridge: { config: { posture, guildId: "G1" } },
    plan: planOf(channels),
    flags: { deletes },
});

const verbs = { apply: guildApply, patch: guildPatch, "preset:swap": presetSwap };

const outcomeOf = async (verb: { apply?: unknown }, call: ReturnType<typeof callOf>) => {
    const apply = verb.apply as (ctx: Applied) => Promise<unknown>;
    const diff = new Proxy(call.plan.diff, {
        get: (held, key) => {
            if (key !== "delete") {
                throw new Error(REACHED);
            }
            return held.delete;
        },
    });
    const ctx = { ...call, plan: { ...call.plan, diff } };
    try {
        await apply(ctx as unknown as Applied);
        return "applied";
    } catch (err) {
        return err instanceof Error ? err.message : String(err);
    }
};

describe("the deletions a preview lists", () => {
    it("are the channels of the layout", () => {
        const { diff } = planOf([NEWS, RAIDS]);
        expect(deletesOf(diff as unknown as Diff)).toBe("C1,C2");
    });

    it("are also the channels a named category takes along, the roles and the webhooks", () => {
        expect(deletesOf(LOSING as unknown as Diff)).toBe("C1,C2,R1,WH1");
    });

    it("are named by the warning of a preset, each once", () => {
        const { total, lines } = destructionOf(LOSING as unknown as Diff);
        expect(total).toBe(["C1", "C2", "K1", "R1", "WH1"].length);
        expect(lines.join("; ")).toBe(
            "channels (2): #news, #raids; categories (1): old; roles (1): member; webhooks (1, URLs unrecoverable): stale",
        );
    });
});

describe("the channels a layout deletes", () => {
    it.each(Object.entries(verbs))("stop %s when the preview named none of them or one of them", async (_, verb) => {
        expect(await outcomeOf(verb, callOf([NEWS], undefined))).toContain("#news (C1)");
        const partly = await outcomeOf(verb, callOf([NEWS, RAIDS], "C1"));
        expect(partly).toContain("#raids (C2)");
        expect(partly).not.toContain("#news");
    });

    it.each(Object.entries(verbs))("let %s go on when each was named or none is deleted", async (_, verb) => {
        expect(await outcomeOf(verb, callOf([NEWS, RAIDS], "C1,C2"))).toBe(REACHED);
        expect(await outcomeOf(verb, callOf([NEWS], "C1,C2"))).toBe(REACHED);
        expect(await outcomeOf(verb, callOf([], undefined))).toBe(REACHED);
    });

    it("need no name under the yolo posture", async () => {
        expect(await outcomeOf(guildApply, callOf([NEWS], undefined, "yolo"))).toBe(REACHED);
    });
});
