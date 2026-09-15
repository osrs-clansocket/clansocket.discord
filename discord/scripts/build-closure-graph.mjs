import ts from "typescript";
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";

const ROOT_URL = new URL("../", import.meta.url);
const ROOT = fileURLToPath(ROOT_URL);
const SRC = join(ROOT, "src");
const BIN = join(ROOT, "bin");
const EXAMPLES = join(ROOT, "examples");
const REPORTS_DIR = join(ROOT, ".lint-reports");
const OUTPUT_FILE = join(REPORTS_DIR, "closure-graph.json");

const DOM_CONSUMER_BUILTINS = new Set(
    "getElementById,getElementsByClassName,getElementsByTagName,getElementsByName,getComputedStyle,getBoundingClientRect,getPropertyValue,getAttribute,getContext,getItem,getTime,getFullYear,getMonth,getDate,hasOwnProperty,hasAttribute,hasChildNodes,hasFocus".split(
        ",",
    ),
);

const EVENT_FN_NAMES = new Set(["emitEvent", "subscribeEvent"]);

function isUpperAscii(code) {
    return code >= 65 && code <= 90;
}

function startsWithPrefixThenCapital(name, prefix) {
    if (!name.startsWith(prefix)) return false;
    if (name.length <= prefix.length) return false;
    return isUpperAscii(name.charCodeAt(prefix.length));
}

function isRegisterFn(name) {
    return startsWithPrefixThenCapital(name, "register");
}

function isConsumerFn(name) {
    if (DOM_CONSUMER_BUILTINS.has(name)) return false;
    if (startsWithPrefixThenCapital(name, "get")) return true;
    if (startsWithPrefixThenCapital(name, "list")) return true;
    if (startsWithPrefixThenCapital(name, "has")) return true;
    return false;
}

function walkDir(dir, onFile) {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        const st = statSync(p);
        if (st.isDirectory()) walkDir(p, onFile);
        else if (p.endsWith(".ts") && !p.endsWith(".test.ts") && !p.endsWith(".d.ts")) onFile(p);
    }
}

function fromAtom(expr, sourceFile) {
    if (!expr) return null;
    if (ts.isIdentifier(expr)) return { kind: "ident", text: expr.text };
    if (ts.isStringLiteral(expr)) return { kind: "literal", text: expr.text };
    if (ts.isPropertyAccessExpression(expr)) return { kind: "ident", text: expr.getText(sourceFile) };
    return null;
}

function fromObjectIdProperty(expr, sourceFile) {
    for (const prop of expr.properties) {
        if (!ts.isPropertyAssignment(prop)) continue;
        if (!prop.name || !ts.isIdentifier(prop.name)) continue;
        if (prop.name.text !== "id" && prop.name.text !== "event") continue;
        const found = fromAtom(prop.initializer, sourceFile);
        if (found) return found;
    }
    return null;
}

function extractIdArg(expr, sourceFile) {
    if (!expr) return null;
    const atom = fromAtom(expr, sourceFile);
    if (atom) return atom;
    if (ts.isObjectLiteralExpression(expr)) return fromObjectIdProperty(expr, sourceFile);
    return null;
}

function visitCallExpression(node, sourceFile, relPath, corpus) {
    if (!ts.isIdentifier(node.expression)) return;
    const fnName = node.expression.text;
    const idArg = extractIdArg(node.arguments[0], sourceFile);
    const entry = { file: relPath, fn: fnName, idArg };
    if (isRegisterFn(fnName)) corpus.registers.push(entry);
    else if (isConsumerFn(fnName)) corpus.consumers.push(entry);
    if (fnName === "emitEvent") corpus.emits.push({ file: relPath, eventArg: idArg });
    if (fnName === "subscribeEvent") corpus.subscribes.push({ file: relPath, eventArg: idArg });
    if (EVENT_FN_NAMES.has(fnName) || fnName === "registerEventListener") corpus.eventActivity.push(entry);
}

function visitInterface(node, relPath, corpus) {
    if (!node.name) return;
    const fields = [];
    for (const member of node.members) {
        if (!ts.isPropertySignature(member)) continue;
        if (!member.name || !ts.isIdentifier(member.name)) continue;
        fields.push({ name: member.name.text, optional: Boolean(member.questionToken) });
    }
    corpus.interfaces.push({ file: relPath, name: node.name.text, fields });
}

function visitVariableStatement(node, relPath, corpus, flags) {
    const isExported = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!isExported) return;
    for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const entry = { file: relPath, name: decl.name.text };
        corpus.exports.push(entry);
        if (flags.isIds) corpus.idsExports.push(entry);
        if (flags.isStrings) corpus.stringsExports.push(entry);
        if (flags.isIcons) corpus.iconsExports.push(entry);
    }
}

function visitFunctionDecl(node, relPath, corpus) {
    const isExported = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!isExported || !node.name) return;
    corpus.exports.push({ file: relPath, name: node.name.text });
}

function visitImport(node, relPath, corpus) {
    if (!ts.isStringLiteral(node.moduleSpecifier)) return;
    const from = node.moduleSpecifier.text;
    if (!node.importClause) {
        corpus.sideEffectImports.push({ file: relPath, from });
        return;
    }
    const names = [];
    const bindings = node.importClause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) names.push(el.propertyName?.text ?? el.name.text);
    }
    if (node.importClause.name) names.push(node.importClause.name.text);
    if (names.length === 0) {
        corpus.sideEffectImports.push({ file: relPath, from });
        return;
    }
    corpus.imports.push({ file: relPath, from, names });
}

function pushExportEntry(name, relPath, corpus, flags) {
    const entry = { file: relPath, name };
    corpus.exports.push(entry);
    if (flags.isIds) corpus.idsExports.push(entry);
    if (flags.isStrings) corpus.stringsExports.push(entry);
    if (flags.isIcons) corpus.iconsExports.push(entry);
}

function visitExportDeclaration(node, relPath, corpus, flags) {
    if (!node.exportClause || !ts.isNamedExports(node.exportClause)) return;
    const hasModule = node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier);
    const consumedNames = [];
    for (const el of node.exportClause.elements) {
        if (hasModule) consumedNames.push(el.propertyName?.text ?? el.name.text);
        pushExportEntry(el.name.text, relPath, corpus, flags);
    }
    if (hasModule) corpus.imports.push({ file: relPath, from: node.moduleSpecifier.text, names: consumedNames });
}

function visitNode(node, sourceFile, relPath, corpus, flags) {
    if (ts.isCallExpression(node)) visitCallExpression(node, sourceFile, relPath, corpus);
    else if (ts.isInterfaceDeclaration(node)) visitInterface(node, relPath, corpus);
    else if (ts.isVariableStatement(node)) visitVariableStatement(node, relPath, corpus, flags);
    else if (ts.isFunctionDeclaration(node)) visitFunctionDecl(node, relPath, corpus);
    else if (ts.isImportDeclaration(node)) visitImport(node, relPath, corpus);
    else if (ts.isExportDeclaration(node)) visitExportDeclaration(node, relPath, corpus, flags);
    ts.forEachChild(node, (child) => visitNode(child, sourceFile, relPath, corpus, flags));
}

function processFile(filePath, corpus) {
    const text = readFileSync(filePath, "utf8");
    const sourceFile = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true);
    const relPath = relative(ROOT, filePath).split("\\").join("/");
    const flags = {
        isIds: relPath.endsWith("-ids.ts"),
        isStrings: relPath.startsWith("src/strings/"),
        isIcons: relPath.startsWith("src/icons/"),
    };
    visitNode(sourceFile, sourceFile, relPath, corpus, flags);
}

const corpus = {
    version: 1,
    registers: [],
    consumers: [],
    emits: [],
    subscribes: [],
    eventActivity: [],
    exports: [],
    imports: [],
    sideEffectImports: [],
    interfaces: [],
    idsExports: [],
    stringsExports: [],
    iconsExports: [],
};

walkDir(SRC, (file) => processFile(file, corpus));
walkDir(BIN, (file) => processFile(file, corpus));
walkDir(EXAMPLES, (file) => processFile(file, corpus));

mkdirSync(REPORTS_DIR, { recursive: true });
writeFileSync(OUTPUT_FILE, JSON.stringify(corpus, null, 2));

console.warn(
    [
        `closure-graph: ${corpus.registers.length} registers`,
        `${corpus.consumers.length} consumers`,
        `${corpus.emits.length} emits`,
        `${corpus.subscribes.length} subscribes`,
        `${corpus.exports.length} exports`,
        `${corpus.imports.length} imports`,
        `${corpus.interfaces.length} interfaces`,
        `${corpus.idsExports.length} id consts`,
        `${corpus.stringsExports.length} strings`,
        `${corpus.iconsExports.length} icons`,
    ].join(", "),
);
