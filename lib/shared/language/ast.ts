import type { Formula } from "@handijitcom/formula";

/** A loop's own value, read with `@index`, `@number`, `@first`, `@last` or `@count`. */
type LoopMeta = "index" | "number" | "first" | "last" | "count";

/** A field reference as written: `customer.name`, `line.price`, `@number`. */
type FieldPath = {
  /** The reference as written, without spaces. */
  text: string;
  /** Its parts between the dots; empty for a loop value. */
  segments: readonly string[];
  /** The loop value it reads, or `null` for a field. */
  meta: LoopMeta | null;
};

/** One value given to a format: a quoted text, a whole number or a field. */
type ArgumentNode =
  | { kind: "text"; value: string }
  | { kind: "number"; value: number }
  | { kind: "path"; path: FieldPath };

/** A format applied to a value: `money:"USD"`. */
type FilterNode = {
  /** The format's name. */
  name: string;
  /** The values given to it, in order. */
  args: readonly ArgumentNode[];
  /** Offset of the format's name in the source. */
  offset: number;
};

/** Text of the template, written out as it is. */
type TextNode = { kind: "text"; value: string };

/** `{{ path | filter … }}`. */
type OutputNode = {
  kind: "output";
  path: FieldPath;
  filters: readonly FilterNode[];
  /** The whole tag as written, for `missing: "keep"`. */
  raw: string;
  /** Offset of the tag. */
  offset: number;
};

/** The result type a condition expression is compiled to: `doğru`, `yanlış` or `boş`. */
type BooleanResult = { readonly type: "boolean" };

/**
 * What a condition tests: one field's truth (`{{#if paid}}`), or a `@handijitcom/formula`
 * expression over the fields (`{{#if total >= 1000 ve değil paid}}`).
 */
type ConditionTest =
  | { kind: "field"; path: FieldPath }
  | {
      kind: "formula";
      formula: Formula<BooleanResult>;
      /** The expression as written, for its error messages. */
      source: string;
      /** Each variable the expression reads, with the field it is read from. */
      variables: readonly { name: string; path: FieldPath }[];
      /** Offset of the expression in its source. */
      offset: number;
    };

/** `{{#if …}}`, `{{#unless …}}` and `{{else if …}}`. */
type IfNode = {
  kind: "if";
  /** `unless`: the branches swap. */
  negate: boolean;
  test: ConditionTest;
  then: TemplateNode[];
  otherwise: TemplateNode[];
  offset: number;
};

/** `{{#each path as alias}}`. */
type EachNode = {
  kind: "each";
  path: FieldPath;
  /** The name each item is read by inside the block. */
  alias: string;
  body: TemplateNode[];
  /** Written out when the list is empty or absent. */
  otherwise: TemplateNode[];
  offset: number;
};

/** `{{> name}}`. */
type PartialNode = { kind: "partial"; name: string; offset: number };

/** One piece of a parsed template. */
type TemplateNode = TextNode | OutputNode | IfNode | EachNode | PartialNode;

export type {
  ArgumentNode,
  BooleanResult,
  ConditionTest,
  EachNode,
  FieldPath,
  FilterNode,
  IfNode,
  LoopMeta,
  OutputNode,
  PartialNode,
  TemplateNode,
  TextNode,
};
