export interface ParsedArgs {
    positional: string[];
    flags: Record<string, any>;
}
