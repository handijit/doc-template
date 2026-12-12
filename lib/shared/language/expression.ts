import type { TemplateErrorCode } from "../errors/template-error";
import type { ArgumentNode, FieldPath, FilterNode, LoopMeta } from "./ast";

/**
 * Throws the template error for a code at an offset of the source; `detail` is a sentence of
 * its own the message carries (a condition's problem, in `@handijitcom/formula`'s words).
 */
type Fail = (
  code: TemplateErrorCode,
  offset: number,
  subject?: string | null,
  detail?: string
) => never;

/** One token of a tag: a word (a field, a format, a number, a keyword), a quoted text, `|` or `:`. */
type Token = {
  kind: "word" | "text" | "pipe" | "colon";
  value: string;
  /** Offset in the source. */
  offset: number;
};

/** A field name's parts: letters of any script (with their combining marks), digits, `_` and `-`. */
const SEGMENT = /^[\p{L}\p{M}\p{N}_-]+$/u;
/** A part that is a number (an index, or a value given to a format). */
const NUMBER = /^-?\d+(?:\.\d+)?$/;
/** A format's name: a letter, then letters, digits and `_`. */
const FILTER_NAME = /^\p{L}[\p{L}\p{N}_]*$/u;
/** The loop values. */
const LOOP_META: ReadonlyMap<string, LoopMeta> = new Map([
  ["@index", "index"],
  ["@number", "number"],
  ["@first", "first"],
  ["@last", "last"],
  ["@count", "count"],
]);
// A deeper reference is a mistake, and the flat-key lookup tries every split of the parts.
const MAX_SEGMENTS = 16;
const WHITESPACE = /\s/;

/**
 * Reads a quoted text that starts at `start` (on its quote): the text without its quotes, a
 * backslash taking the next character as it is, and the offset after the closing quote; `null`
 * when the text never closes.
 */
const readQuoted = (
  text: string,
  start: number
): { value: string; end: number } | null => {
  const quote = text[start];
  let value = "";
  for (let i = start + 1; i < text.length; i += 1) {
    const character = text[i] as string;
    if (character === quote) return { value, end: i + 1 };
    if (character === "\\" && i + 1 < text.length) {
      i += 1;
      value += text[i] as string;
    } else {
      value += character;
    }
  }
  return null;
};

const isQuote = (character: string): boolean =>
  character === '"' || character === "'";

/** The tokens of a tag's inside; `base` is the offset of `inner` in the source. */
const tokenize = (inner: string, base: number): Token[] => {
  const tokens: Token[] = [];
  let i = 0;
  while (i < inner.length) {
    const character = inner[i] as string;
    if (WHITESPACE.test(character)) {
      i += 1;
    } else if (character === "|" || character === ":") {
      tokens.push({
        kind: character === "|" ? "pipe" : "colon",
        value: character,
        offset: base + i,
      });
      i += 1;
    } else if (isQuote(character)) {
      // The tag's end was found outside quotes, so every quote inside it closes.
      const quoted = readQuoted(inner, i) as { value: string; end: number };
      tokens.push({ kind: "text", value: quoted.value, offset: base + i });
      i = quoted.end;
    } else {
      let end = i;
      while (
        end < inner.length &&
        !WHITESPACE.test(inner[end] as string) &&
        !"|:".includes(inner[end] as string) &&
        !isQuote(inner[end] as string)
      )
        end += 1;
      tokens.push({
        kind: "word",
        value: inner.slice(i, end),
        offset: base + i,
      });
      i = end;
    }
  }
  return tokens;
};

/** A field reference, or `null` when the word cannot be one. */
const parsePath = (word: string): FieldPath | null => {
  const meta = LOOP_META.get(word);
  if (meta !== undefined) return { text: word, segments: [], meta };
  // A name may start with a digit (`{{1}}`, a WhatsApp template's positional parameter); only
  // a format's value reads a number as a number.
  const segments = word.split(".");
  if (
    segments.length > MAX_SEGMENTS ||
    !segments.every((segment) => SEGMENT.test(segment))
  )
    return null;
  return { text: word, segments, meta: null };
};

/** A field reference that must be valid. */
const requirePath = (token: Token, fail: Fail): FieldPath =>
  parsePath(token.value) ?? fail("invalid-path", token.offset, token.value);

/** `path | filter:arg … | …`, the inside of an output tag. */
const parseOutput = (
  inner: string,
  base: number,
  fail: Fail
): { path: FieldPath; filters: FilterNode[] } => {
  const tokens = tokenize(inner, base);
  const whole = inner.trim();
  const head = tokens[0] as Token;
  if (head.kind !== "word") fail("invalid-expression", head.offset, whole);
  const path = requirePath(head, fail);
  const filters: FilterNode[] = [];
  let i = 1;
  while (i < tokens.length) {
    const pipe = tokens[i] as Token;
    const name = tokens[i + 1];
    if (
      pipe.kind !== "pipe" ||
      name?.kind !== "word" ||
      !FILTER_NAME.test(name.value)
    )
      fail("invalid-expression", pipe.offset, whole);
    const args: ArgumentNode[] = [];
    i += 2;
    while (tokens[i]?.kind === "colon") {
      const arg = tokens[i + 1];
      if (arg === undefined || arg.kind === "pipe" || arg.kind === "colon")
        fail("invalid-expression", (tokens[i] as Token).offset, whole);
      if (arg.kind === "text") {
        args.push({ kind: "text", value: arg.value });
      } else if (NUMBER.test(arg.value)) {
        const value = Number(arg.value);
        if (!Number.isSafeInteger(value))
          fail("invalid-argument", name.offset, name.value);
        args.push({ kind: "number", value });
      } else {
        args.push({ kind: "path", path: requirePath(arg, fail) });
      }
      i += 2;
    }
    filters.push({ name: name.value, args, offset: name.offset });
  }
  return { path, filters };
};

export type { Fail, Token };
export { parseOutput, parsePath, readQuoted, requirePath, tokenize };
