import { describe, expect, it } from "vitest";
import { applySections } from "../orchestrators/difference.orchestrator.ts";
import type { ExecutorContext } from "../../core/types/difference.types.ts";

const VIEW_CHANNEL = "1024";
const HIDDEN = { allowBits: "0", denyBits: VIEW_CHANNEL, targetId: "R1", targetType: "role" };

const right = (channel: string) => ({
    allowBits: "0",
    allowNames: "",
    channel,
    channelId: null,
    denyBits: VIEW_CHANNEL,
    denyNames: "ViewChannel",
    role: "all",
    roleId: null,
    targetType: "role",
});

const contextOf = function contextOf(refused: string | null, roles: Record<string, string> = { all: "R1" }) {
    const ran: string[] = [];
    const given: unknown[] = [];
    const errors: { label: string }[] = [];
    const stub = {
        diff: {
            categories: { create: [{ name: "staff", position: null, ref: "staff" }], update: [] },
            channels: { create: [{ name: "plans", parentRef: "staff", ref: "plans", type: "text" }], update: [] },
            delete: { categories: [], channels: [], roles: [] },
            guild: null,
            messages: { send: [], skipped: [] },
            onboarding: null,
            permissions: { set: [right("plans"), right("staff")] },
            roles: { create: [], position: [], update: [] },
            webhooks: { create: [], update: [] },
        },
        errors,
        refMap: { categories: {}, channels: {}, roles, webhooks: {} },
        run: async (label: string, _verb: unknown, flags: { rights?: string }) => {
            await Promise.resolve();
            ran.push(label);
            if (flags.rights !== undefined) {
                given.push(JSON.parse(flags.rights));
            }
            return label === refused ? null : { result: { id: `id of ${label}` } };
        },
    };
    return { context: stub as unknown as ExecutorContext, errors, given, ran };
};

describe("the rights of a new category", () => {
    it("are set before a channel is created under it, and the creation carries the channel's own", async () => {
        const { context, errors, given, ran } = contextOf(null);
        await applySections(context);
        expect(ran).toEqual(["category.create:staff", "perm.set:staff/all", "channel.create:plans"]);
        expect(given).toEqual([[HIDDEN]]);
        expect(errors).toHaveLength(0);
    });

    it("stand beside those a replaced channel held, with the configuration's last", async () => {
        const { context, given } = contextOf(null);
        const former = { ...HIDDEN, targetId: "M1", targetType: "member" as const };
        context.diff.channels.create.forEach((ch) => {
            ch.formerRights = [former];
        });
        await applySections(context);
        expect(given).toEqual([[former, HIDDEN]]);
    });

    it("hold back its channels when the category was not created", async () => {
        const { context, errors, ran } = contextOf("category.create:staff");
        await applySections(context);
        expect(ran).toEqual(["category.create:staff"]);
        expect(errors.map((error) => error.label)).toEqual(["channel.create:plans", "perm.set:staff/all"]);
    });

    it("hold back its channels when one of them was not set", async () => {
        const { context, errors, ran } = contextOf("perm.set:staff/all");
        await applySections(context);
        expect(ran).toEqual(["category.create:staff", "perm.set:staff/all"]);
        expect(errors.map((error) => error.label)).toEqual(["channel.create:plans"]);
    });

    it("hold back a channel when the role of a right is unknown", async () => {
        const { context, errors, ran } = contextOf(null, {});
        await applySections(context);
        expect(ran).toEqual(["category.create:staff"]);
        expect(errors.map((error) => error.label)).toEqual(["perm.set:staff/all", "channel.create:plans"]);
    });
});
