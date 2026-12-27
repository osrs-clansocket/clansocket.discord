import { decodePermissions, encodePermissions, listPermissionNames } from "../converters/permission.converter.ts";
import { creationRights, exactRights, rightsOf, roleOverwritesOf } from "../rules/permission.rule.ts";
import { recreationOf } from "../rules/channel.rule.ts";
import { describe, expect, it } from "vitest";

const NONE = BigInt(0);
const ADMINISTRATOR = BigInt("0x0000000000000008");
const VIEW_CHANNEL = BigInt("0x0000000000000400");
const SEND_MESSAGES = BigInt("0x0000000000000800");
const LEAST_FLAG_COUNT = 20;

describe("permission encoding", () => {
    it("encodes empty input as 0n", () => {
        expect(encodePermissions(null)).toBe(NONE);
        expect(encodePermissions(undefined)).toBe(NONE);
        expect(encodePermissions("")).toBe(NONE);
    });

    it("passes BigInt input through unchanged", () => {
        expect(encodePermissions(VIEW_CHANNEL)).toBe(VIEW_CHANNEL);
    });

    it("encodes a single permission name to its bitfield", () => {
        expect(encodePermissions("ViewChannel")).toBe(VIEW_CHANNEL);
    });

    it("encodes a comma-separated list of permission names", () => {
        expect(encodePermissions("ViewChannel,SendMessages")).toBe(VIEW_CHANNEL | SEND_MESSAGES);
    });

    it("encodes a numeric string as BigInt", () => {
        expect(encodePermissions(String(ADMINISTRATOR))).toBe(ADMINISTRATOR);
    });

    it("throws on unknown permission names", () => {
        expect(() => encodePermissions("NonExistentPerm")).toThrow("unknown permission");
    });
});

describe("permission decoding", () => {
    it("decodes a bitfield into an array of permission names", () => {
        const names = decodePermissions(VIEW_CHANNEL | SEND_MESSAGES);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("SendMessages");
    });

    it("round-trips encode → decode → encode", () => {
        const bits = encodePermissions("ViewChannel,EmbedLinks,AttachFiles");
        expect(encodePermissions(decodePermissions(bits))).toBe(bits);
    });

    it("lists all valid permission names", () => {
        const names = listPermissionNames();
        expect(names.length).toBeGreaterThan(LEAST_FLAG_COUNT);
        expect(names).toContain("ViewChannel");
        expect(names).toContain("Administrator");
    });
});

const hidden = { allowBits: "0", denyBits: String(VIEW_CHANNEL), targetId: "1", targetType: "role" } as const;
const seen = { allowBits: String(VIEW_CHANNEL), denyBits: "0", targetId: "2", targetType: "member" } as const;

describe("the rights a channel is created with", () => {
    it("hold those of the category, and the channel's own take the place of one with the same target", () => {
        const own = { ...seen, allowBits: "0", denyBits: String(SEND_MESSAGES) };
        expect(creationRights([hidden, seen], [own])).toEqual([
            { allow: NONE, deny: VIEW_CHANNEL, id: "1", type: 0 },
            { allow: NONE, deny: SEND_MESSAGES, id: "2", type: 1 },
        ]);
    });

    it("give a deleted channel back its own rights alone, through its text", () => {
        const former = { name: "a", nsfw: false, parentId: "9", slowmode: null, topic: null, type: "text" };
        const { args } = recreationOf({ ...former, rights: exactRights([seen], [hidden]) });
        expect(creationRights([seen], rightsOf(String(args.rights)))).toEqual([
            { allow: NONE, deny: NONE, id: "2", type: 1 },
            { allow: NONE, deny: VIEW_CHANNEL, id: "1", type: 0 },
        ]);
        expect(recreationOf({ ...former, rights: [] }).args.rights).toBeUndefined();
    });
});

describe("the rights a command names", () => {
    it("are read from their text, and an entry with a missing field or an unknown target type throws", () => {
        expect(rightsOf(JSON.stringify([hidden]))).toEqual([hidden]);
        expect(() => rightsOf(JSON.stringify([{ ...hidden, targetType: "Role" }]))).toThrow("--rights must be");
        expect(() => rightsOf('[{"targetId":"1"}]')).toThrow("--rights must be");
        expect(() => rightsOf("{}")).toThrow("--rights must be");
    });

    it("of a role by channel are read from their text, and an entry with a missing field throws", () => {
        const held = { allowBits: "0", channelId: "CH1", denyBits: String(VIEW_CHANNEL) };
        expect(roleOverwritesOf(JSON.stringify([held]))).toEqual([held]);
        expect(() => roleOverwritesOf('[{"channelId":"CH1"}]')).toThrow("--overwrites must be");
    });
});
