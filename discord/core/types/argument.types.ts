export type RawFlags = ReadonlyMap<string, string | true>;

export interface ParsedArgs {
    positional: string[];
    flags: RawFlags;
}
