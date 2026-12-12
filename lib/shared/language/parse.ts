import type {
  ArgumentNode,
  ConditionTest,
  EachNode,
  FieldPath,
  IfNode,
  TemplateNode,
} from "./ast";
import type { Fail } from "./expression";
import { parseOutput, parsePath, readQuoted, tokenize } from "./expression";

/** How deep blocks may nest. */
const MAX_DEPTH = 32;
/** A loop item's name inside `each`. */
const ALIAS = /^[\p{L}_][\p{L}\p{N}_]*$/u;
/** A partial's name. */
const PARTIAL_NAME = /^[\p{L}\p{N}_-]+$/u;
/** What may stand between a standalone tag and the end of its line. */
const LINE_END = /[ \t]*(?:\r?\n|$)/y;
const BLANK = /^[ \t]*$/;

type BlockKind = "if" | "unless" | "each";

/** An open block while parsing. */
type Frame = {
  /** The closing tag it waits for: the block's own kind, also for an `else if` inside it. */
  kind: BlockKind;
  node: IfNode | EachNode;
  /** Past its `else`. */
  inElse: boolean;
  /** An `else if`: closed together with the block it continues. */
  chained: boolean;
  offset: number;
};

/** Compiles a condition that is not one field's name: a `@handijitcom/formula` expression. */
type CompileCondition = (expression: string, offset: number) => ConditionTest;

/** `{{#if`, `{{#unless` and `{{else if`: tags whose inside is a condition. */
const CONDITION_TAG = /\s*(?:#if|#unless|else\s+if)(?=\s|\}\})/y;

/**
 * The offset after the `}}` that closes a tag whose inside starts at `from`, quoted texts
 * skipped; `-1` when it does not close before another `{{` or the end. A condition is quoted
 * the formula's way: only `"`, doubled inside a text, no backslash.
 */
const tagEnd = (source: string, from: number): number => {
  CONDITION_TAG.lastIndex = from;
  const condition = CONDITION_TAG.test(source);
  for (let i = from; i < source.length; i += 1) {
    const character = source[i] as string;
    if (condition && character === '"') {
      // A doubled quote closes the text and opens it again, so the next quote alone decides.
      const close = source.indexOf('"', i + 1);
      if (close === -1) return -1;
      i = close;
    } else if (!condition && (character === '"' || character === "'")) {
      const quoted = readQuoted(source, i);
      if (quoted === null) return -1;
      i = quoted.end - 1;
    } else if (source.startsWith("}}", i)) {
      return i + 2;
    } else if (source.startsWith("{{", i)) {
      return -1;
    }
  }
  return -1;
};

const BLOCK_KINDS: ReadonlySet<string> = new Set(["if", "unless", "each"]);

/**
 * Parses a template's source into its nodes. Blocks, `else`, comments and partials that stand
 * alone on their line take the line with them, so that a text template reads as it is laid
 * out; `\{{` writes `{{`.
 */
const parseTemplate = (
  source: string,
  fail: Fail,
  compileCondition: CompileCondition
): TemplateNode[] => {
  const root: TemplateNode[] = [];
  const stack: Frame[] = [];

  const container = (): TemplateNode[] => {
    const frame = stack.at(-1);
    if (frame === undefined) return root;
    if (frame.node.kind === "each")
      return frame.inElse ? frame.node.otherwise : frame.node.body;
    return frame.inElse ? frame.node.otherwise : frame.node.then;
  };
  const pushText = (value: string): void => {
    if (value === "") return;
    const nodes = container();
    const last = nodes.at(-1);
    if (last?.kind === "text") last.value += value;
    else nodes.push({ kind: "text", value });
  };
  const open = (frame: Frame): void => {
    if (stack.length >= MAX_DEPTH)
      fail("too-deep", frame.offset, String(MAX_DEPTH));
    container().push(frame.node);
    stack.push(frame);
  };
  // A condition: one field's name (its truth), or an expression for @handijitcom/formula.
  const condition = (
    rest: string,
    base: number,
    start: number,
    whole: string
  ): ConditionTest => {
    const expression = rest.trim();
    if (expression === "") fail("invalid-expression", start, whole);
    const path = /\s/.test(expression) ? null : parsePath(expression);
    if (path !== null) return { kind: "field", path };
    return compileCondition(
      expression,
      base + (rest.length - rest.trimStart().length)
    );
  };

  let cursor = 0;
  let textStart = 0;
  for (;;) {
    const start = source.indexOf("{{", cursor);
    if (start === -1) break;
    if (start > 0 && source[start - 1] === "\\") {
      pushText(`${source.slice(textStart, start - 1)}{{`);
      cursor = textStart = start + 2;
      continue;
    }

    let end: number;
    let standalone = true;
    let action: () => void;
    if (source.startsWith("{{!", start)) {
      const long = source.startsWith("{{!--", start);
      const close = long
        ? source.indexOf("--}}", start + 5)
        : source.indexOf("}}", start + 3);
      if (close === -1) fail("unclosed-tag", start);
      end = close + (long ? 4 : 2);
      action = () => undefined;
    } else {
      end = tagEnd(source, start + 2);
      if (end === -1) fail("unclosed-tag", start);
      const raw = source.slice(start, end);
      const inner = raw.slice(2, -2);
      const whole = inner.trim();
      const base = start + 2 + (inner.length - inner.trimStart().length);
      if (whole === "") fail("empty-tag", start);
      const first = whole[0] as string;
      const rest = whole.slice(1);
      const restBase = base + 1;

      if (first === "#") {
        const keyword = (/^\S*/.exec(rest) as RegExpExecArray)[0];
        if (!BLOCK_KINDS.has(keyword)) fail("unknown-block", start, keyword);
        const kind = keyword as BlockKind;
        const after = rest.slice(keyword.length);
        const afterBase = restBase + keyword.length;
        if (kind === "each") {
          const tokens = tokenize(after, afterBase);
          const [list, as, alias] = tokens;
          if (
            tokens.length !== 3 ||
            list?.kind !== "word" ||
            as?.kind !== "word" ||
            as.value !== "as" ||
            alias?.kind !== "word"
          )
            fail("invalid-expression", start, whole);
          const path =
            parsePath(list.value) ??
            fail("invalid-path", list.offset, list.value);
          if (!ALIAS.test(alias.value))
            fail("invalid-path", alias.offset, alias.value);
          action = () =>
            open({
              kind,
              node: {
                kind: "each",
                path,
                alias: alias.value,
                body: [],
                otherwise: [],
                offset: start,
              },
              inElse: false,
              chained: false,
              offset: start,
            });
        } else {
          const test = condition(after, afterBase, start, whole);
          action = () =>
            open({
              kind,
              node: {
                kind: "if",
                negate: kind === "unless",
                test,
                then: [],
                otherwise: [],
                offset: start,
              },
              inElse: false,
              chained: false,
              offset: start,
            });
        }
      } else if (first === "/") {
        const keyword = rest.trim();
        if (!BLOCK_KINDS.has(keyword)) fail("unknown-block", start, keyword);
        action = () => {
          const root = stack.findLast((frame) => !frame.chained);
          if (root === undefined) fail("unexpected-close", start, keyword);
          if (root.kind !== keyword) fail("mismatched-close", start, root.kind);
          stack.length = stack.lastIndexOf(root);
        };
      } else if (whole === "else" || /^else\s/.test(whole)) {
        const afterElse = whole.slice(4);
        const afterElseBase = base + 4;
        const chained =
          afterElse.trim() === ""
            ? null
            : /^\s+if\s/.test(afterElse)
              ? condition(
                  afterElse.replace(/^\s+if/, (match) =>
                    " ".repeat(match.length)
                  ),
                  afterElseBase,
                  start,
                  whole
                )
              : fail("invalid-expression", start, whole);
        action = () => {
          const frame = stack.at(-1);
          if (
            frame === undefined ||
            frame.inElse ||
            (chained !== null && frame.node.kind === "each")
          )
            fail("unexpected-else", start);
          frame.inElse = true;
          if (chained !== null)
            open({
              kind: frame.kind,
              node: {
                kind: "if",
                negate: false,
                test: chained,
                then: [],
                otherwise: [],
                offset: start,
              },
              inElse: false,
              chained: true,
              offset: start,
            });
        };
      } else if (first === ">") {
        const name = rest.trim();
        if (!PARTIAL_NAME.test(name)) fail("invalid-expression", start, whole);
        action = () =>
          container().push({ kind: "partial", name, offset: start });
      } else {
        standalone = false;
        const { path, filters } = parseOutput(inner, start + 2, fail);
        action = () =>
          container().push({
            kind: "output",
            path,
            filters,
            raw,
            offset: start,
          });
      }
    }

    // A tag alone on its line (only spaces or tabs around it) takes the line with it.
    let textEnd = start;
    let next = end;
    if (standalone) {
      const lineStart = source.lastIndexOf("\n", start - 1) + 1;
      LINE_END.lastIndex = end;
      const lineEnd = LINE_END.exec(source);
      if (
        lineStart >= textStart &&
        BLANK.test(source.slice(lineStart, start)) &&
        lineEnd !== null
      ) {
        textEnd = lineStart;
        next = end + lineEnd[0].length;
      }
    }
    pushText(source.slice(textStart, textEnd));
    action();
    cursor = textStart = next;
  }
  pushText(source.slice(textStart));

  const unclosed = stack.findLast((frame) => !frame.chained);
  if (unclosed !== undefined)
    fail("unclosed-block", unclosed.offset, unclosed.kind);
  return root;
};

/**
 * connect-messaging's placeholder, the whole of the `fields` syntax: letters, digits, `_`, `.` and
 * `-` between the braces, spaces around them allowed.
 */
const PLACEHOLDER = /\{\{\s*([\p{L}\p{N}_.-]+)\s*\}\}/gu;

/**
 * Parses a template in the `fields` syntax: every placeholder is a field, and everything else,
 * other braces included, is text as written. A name that is not a dotted path of the language
 * (`.a`, `a..b`) is read as one key.
 */
const parseFields = (source: string): TemplateNode[] => {
  const nodes: TemplateNode[] = [];
  let textStart = 0;
  for (const match of source.matchAll(PLACEHOLDER)) {
    const [raw, name] = match as unknown as [string, string];
    const offset = match.index;
    if (offset > textStart)
      nodes.push({ kind: "text", value: source.slice(textStart, offset) });
    nodes.push({
      kind: "output",
      path: parsePath(name) ?? { text: name, segments: [name], meta: null },
      filters: [],
      raw,
      offset,
    });
    textStart = offset + raw.length;
  }
  if (textStart < source.length)
    nodes.push({ kind: "text", value: source.slice(textStart) });
  return nodes;
};

/** Every path argument of a node's formats. */
const pathArguments = (args: readonly ArgumentNode[]): FieldPath[] =>
  args.flatMap((arg) => (arg.kind === "path" ? [arg.path] : []));

export type { CompileCondition };
export { MAX_DEPTH, parseFields, parseTemplate, pathArguments };
