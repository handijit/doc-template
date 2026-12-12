import type { Format } from "@handijitcom/app-kit";

import type { TemplateErrorCode } from "../errors/template-error";
import { templateError } from "../errors/template-error";
import { escapeHtml } from "../escape/escape-html";
import type {
  CompanyPartial,
  CompanyPartialOutput,
} from "../document/company-partials";
import type { DocTemplateTexts } from "../texts/texts";
import type { OutputNode, TemplateNode } from "./ast";
import { evaluateCondition } from "./condition";
import type { ArgumentSpec, FilterContext, TemplateFilter } from "./filters";
import { BUILTIN_FILTERS, fitsArgument } from "./filters";
import type { LoopScope } from "./resolve";
import { isTruthy, NOT_FOUND, resolvePath } from "./resolve";

/** Whether values are escaped for HTML or written as they are. */
type TemplateMode = "html" | "text";

/** The whole language, or only connect-messaging's `{{name}}` placeholders. */
type TemplateSyntax = "full" | "fields";

/** A source the nodes came from: the template itself (`partial: null`) or a partial. */
type Origin = { source: string; partial: string | null };

/** A partial a template reaches: parsed from its source, or one the theme draws. */
type ProgramPartial = {
  nodes: TemplateNode[];
  origin: Origin;
  /** The theme's letterhead or footer; its nodes are none. */
  builtin?: CompanyPartial;
};

/** Everything a compiled template carries into its renders. */
type Program = {
  mode: TemplateMode;
  nodes: readonly TemplateNode[];
  main: Origin;
  /** The parsed partials the template reaches, by name. */
  partials: ReadonlyMap<string, ProgramPartial>;
  filters: Readonly<Record<string, TemplateFilter>>;
  texts: DocTemplateTexts;
};

/** One render's settings, already checked. */
type RenderSettings = {
  format: Format;
  today: string | undefined;
  keep: boolean;
  maxLength: number;
};

/** The output and the fields that had no value. */
type RenderResult = {
  /** The rendered document or text. */
  output: string;
  /**
   * The fields that had no value, each once, as written, in order of appearance: a program
   * shows them before it prints or sends.
   */
  missing: string[];
};

/** Renders a compiled template's nodes with the data. */
const renderProgram = (
  program: Program,
  data: unknown,
  settings: RenderSettings
): RenderResult => {
  const { mode, texts, filters } = program;
  const parts: string[] = [];
  const missing = new Set<string>();
  let length = 0;
  const context: FilterContext = {
    format: settings.format,
    texts,
    // The format's empty mark, the one its formatters write for an empty value.
    empty: settings.format.formatRate(null),
  };

  const fail = (
    origin: Origin,
    code: TemplateErrorCode,
    offset: number,
    subject: string,
    detail = ""
  ): never => {
    throw templateError({ ...origin, texts }, code, offset, subject, detail);
  };
  const emit = (text: string): void => {
    length += text.length;
    if (length > settings.maxLength)
      fail(program.main, "too-large", 0, String(settings.maxLength));
    parts.push(text);
  };
  const escape = (text: string): string =>
    mode === "html" ? escapeHtml(text) : text;

  const printable = (
    value: unknown,
    node: OutputNode,
    origin: Origin
  ): string => {
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (typeof value === "bigint") return String(value);
    if (typeof value === "boolean")
      return value ? texts.values.yes : texts.values.no;
    // A stored number is a safe integer (the data contract); anything else needs a format.
    if (typeof value === "number" && Number.isSafeInteger(value))
      return String(value);
    return fail(origin, "invalid-value", node.offset, node.path.text);
  };

  const output = (
    node: OutputNode,
    scope: LoopScope | null,
    origin: Origin
  ): void => {
    const skip = (field: string): void => {
      missing.add(field);
      if (settings.keep) emit(escape(node.raw));
    };
    const found = resolvePath(node.path, data, scope);
    let value = found === NOT_FOUND ? undefined : found;
    if (
      value === undefined &&
      !node.filters.some((filter) => filter.name === "default")
    ) {
      skip(node.path.text);
      return;
    }
    for (const filter of node.filters) {
      const args: unknown[] = [];
      for (const arg of filter.args) {
        if (arg.kind !== "path") {
          args.push(arg.value);
          continue;
        }
        const argument = resolvePath(arg.path, data, scope);
        // A missing currency or unit must not become the default one on a printed page.
        if (argument === NOT_FOUND || argument === undefined) {
          skip(arg.path.text);
          return;
        }
        args.push(argument);
      }
      const subject = `${node.path.text} | ${filter.name}`;
      const builtin = Object.hasOwn(BUILTIN_FILTERS, filter.name)
        ? BUILTIN_FILTERS[filter.name]
        : undefined;
      if (builtin === undefined) {
        value = (filters[filter.name] as TemplateFilter)(value, ...args);
        continue;
      }
      if (
        !args.every((arg, index) =>
          fitsArgument(builtin.args[index] as ArgumentSpec, arg)
        )
      )
        fail(origin, "invalid-value", filter.offset, subject);
      try {
        value = builtin.apply(value, args, context);
      } catch {
        // A built-in throws only for a value it cannot format: app-kit's TypeError for a
        // number that is not a safe integer, its RangeError for an unknown currency, or the
        // format's own check.
        fail(origin, "invalid-value", filter.offset, subject);
      }
    }
    emit(escape(printable(value, node, origin)));
  };

  const walk = (
    nodes: readonly TemplateNode[],
    scope: LoopScope | null,
    origin: Origin
  ): void => {
    for (const node of nodes) {
      switch (node.kind) {
        case "text":
          emit(node.value);
          break;
        case "output":
          output(node, scope, origin);
          break;
        case "if": {
          const { test } = node;
          let holds: boolean;
          if (test.kind === "field") {
            holds = isTruthy(resolvePath(test.path, data, scope));
          } else {
            const answer = evaluateCondition(
              test,
              (path) => resolvePath(path, data, scope),
              settings.today
            );
            holds =
              typeof answer === "boolean"
                ? answer
                : fail(
                    origin,
                    "condition-failed",
                    test.offset + answer.start,
                    test.source,
                    answer.message
                  );
          }
          walk(
            holds !== node.negate ? node.then : node.otherwise,
            scope,
            origin
          );
          break;
        }
        case "each": {
          const list = resolvePath(node.path, data, scope);
          if (
            list === NOT_FOUND ||
            list === undefined ||
            list === null ||
            (Array.isArray(list) && list.length === 0)
          ) {
            walk(node.otherwise, scope, origin);
          } else if (Array.isArray(list)) {
            for (let index = 0; index < list.length; index += 1) {
              const item: unknown = list[index];
              walk(
                node.body,
                {
                  alias: node.alias,
                  item,
                  index,
                  count: list.length,
                  parent: scope,
                },
                origin
              );
            }
          } else {
            fail(origin, "invalid-value", node.offset, node.path.text);
          }
          break;
        }
        default: {
          const partial = program.partials.get(node.name) as ProgramPartial;
          if (partial.builtin === undefined) {
            walk(partial.nodes, scope, partial.origin);
            break;
          }
          let drawn: CompanyPartialOutput;
          try {
            drawn = partial.builtin.render((path) =>
              resolvePath(path, data, scope)
            );
          } catch {
            // The theme refuses a company field that is not a text or a logo that is not a
            // data:image URL: the data's mistake, at the partial's tag.
            drawn = fail(origin, "invalid-value", node.offset, node.name);
          }
          if (drawn.missing !== null) missing.add(drawn.missing);
          emit(drawn.output);
        }
      }
    }
  };

  walk(program.nodes, null, program.main);
  return { output: parts.join(""), missing: [...missing] };
};

export type {
  Origin,
  Program,
  ProgramPartial,
  RenderResult,
  RenderSettings,
  TemplateMode,
  TemplateSyntax,
};
export { renderProgram };
