const FIELD_VALUE_CAP = 1024;
const ELLIPSIS = "...";

export function capField(value: string): string {
    if (value.length <= FIELD_VALUE_CAP) {
        return value;
    }
    return `${value.slice(0, FIELD_VALUE_CAP - ELLIPSIS.length)}${ELLIPSIS}`;
}

export function tagChannel(id: string) {
    return `<#${id}>`;
}

export function tagRole(id: string, everyoneId?: string) {
    if (everyoneId && id === everyoneId) {
        return "@everyone";
    }
    return `<@&${id}>`;
}

export function tagUser(id: string) {
    return `<@${id}>`;
}

export function inlineCode(value: string | number | bigint) {
    return `\`${value}\``;
}

export function codeBlock(content: string, lang = "") {
    return `\`\`\`${lang}\n${content}\n\`\`\``;
}
