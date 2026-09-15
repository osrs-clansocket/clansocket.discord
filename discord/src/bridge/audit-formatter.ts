export function tagChannel(id: string) {
    return `<#${id}>`;
}

export function tagRole(id: string, everyoneId?: string) {
    if (everyoneId && id === everyoneId) return "@everyone";
    return `<@&${id}>`;
}

export function inlineCode(value: string | number | bigint) {
    return `\`${value}\``;
}

export function codeBlock(content: string, lang = "") {
    return `\`\`\`${lang}\n${content}\n\`\`\``;
}
