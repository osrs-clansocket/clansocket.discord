import { codeBlock, inlineCode, tagChannel, tagRole } from "../../src/bridge/audit-formatter.ts";
import { describe, expect, it } from "vitest";

describe("audit-formatter", () => {
    it("tagChannel wraps an id with <#> tag", () => {
        expect(tagChannel("12345")).toBe("<#12345>");
    });

    it("tagRole wraps an id with <@&> tag", () => {
        expect(tagRole("67890")).toBe("<@&67890>");
    });

    it("tagRole returns @everyone literal when id matches guild id", () => {
        expect(tagRole("9999", "9999")).toBe("@everyone");
    });

    it("inlineCode wraps in backticks", () => {
        expect(inlineCode("foo")).toBe("`foo`");
    });

    it("codeBlock wraps in triple-backticks", () => {
        expect(codeBlock("hello", "ts")).toBe("```ts\nhello\n```");
    });
});
