import type { Format, TextOverrides } from "@handijitcom/app-kit";
import type { FormulaEnvironment } from "@handijitcom/formula";
import {
  formatDateTime,
  formatDay,
  formatKurus,
  formatMoney,
  formatPct,
  formatPpm,
  formatPrice,
  formatQuantity,
  formatRate,
  formatRelativeDay,
  formatScaled,
  formatBytes,
  mergeTexts,
} from "@handijitcom/app-kit";

import { COMPANY_PARTIALS } from "../document/company-partials";
import type { CompanyPartial } from "../document/company-partials";
import type { ErrorSite } from "../errors/template-error";
import { templateError } from "../errors/template-error";
import type { DocTemplateTexts } from "../texts/texts";
import { DOC_TEMPLATE_TEXTS } from "../texts/texts";
import type { FieldPath, OutputNode, TemplateNode } from "./ast";
import { compileCondition, conditionEnvironment } from "./condition";
import type { Fail } from "./expression";
import { parsePath } from "./expression";
import type { ArgumentSpec, BuiltinFilter, TemplateFilter } from "./filters";
import { BUILTIN_FILTERS, fitsArgument } from "./filters";
import { parseFields, parseTemplate, pathArguments } from "./parse";
import type {
  Origin,
  Program,
  ProgramPartial,
  RenderResult,
  TemplateMode,
  TemplateSyntax,
} from "./render";
import { renderProgram } from "./render";
import { isContainer, NOT_FOUND, resolvePath } from "./resolve";

/** How a template is compiled. */
type CompileOptions = {
  /** `html` (the default) escapes every value for HTML; `text` writes values as they are (a message, a plain receipt). */
  mode?: TemplateMode;
  /**
   * `full` (the default) is the whole language. `fields` reads only `{{name}}` placeholders,
   * connect-messaging's message templates as they are: any other text, braces included, is written
   * as it is, so a template written for connect-messaging renders the same.
   */
  syntax?: TemplateSyntax;
  /** The program's own formats by name, beside the built-in ones (whose names they may not take). */
  filters?: Readonly<Record<string, TemplateFilter>>;
  /** Partials by name, in the template language: `{{> name}}`. One named `letterhead` or `footer` replaces the theme's. */
  partials?: Readonly<Record<string, string>>;
  /** The program's words over the package's Turkish defaults (`DOC_TEMPLATE_TEXTS`). */
  texts?: TextOverrides<DocTemplateTexts>;
  /**
   * What a condition expression (`{{#if total >= 1000 ve değil paid}}`, `@handijitcom/formula`'s
   * language) may read: `variables`, the fields by name with their types, and the program's
   * own `functions`. Every variable is read as nullable: an absent field is `boş`.
   */
  conditions?: FormulaEnvironment;
};

/**
 * A field a document cannot be printed without, as written in the template (`kurum_metni`,
 * `company.terms`), and the words a person knows it by. The skeleton of a legal text (a
 * consent form, a contract) leaves the institution's own text to a field like this: until it
 * is filled, the render refuses with `required-empty` instead of printing an empty clause.
 */
type RequiredField = string | { field: string; label: string };

/** How a compiled template is rendered. */
type RenderOptions = {
  /** The formatters of the company: `createFormat({ timeZone, … })` of app-kit. Default the Turkish ones in Europe/Istanbul. */
  format?: Format;
  /** What a field without a value writes: nothing (`empty`, the default) or its tag as written (`keep`). */
  missing?: "empty" | "keep";
  /** The longest output in characters; past it the render stops with `too-large`. Default 10,000,000. */
  maxLength?: number;
  /** The company's today as `YYYY-MM-DD`, for a condition that calls `BUGÜN()`; read in the company's time zone (`@handijitcom/tr`). */
  today?: string;
  /**
   * Fields of the data that must hold a value: a text with more than spaces, a list with an
   * item, or any other value. One that is absent, `null` or blank stops the render with a
   * `TemplateError` (`required-empty`) at the field's first tag, its label in the sentence.
   */
  required?: readonly RequiredField[];
};

/** A template parsed and checked once, rendered as often as needed. */
type CompiledTemplate = {
  /** How values are written. */
  readonly mode: TemplateMode;
  /** The language it was read in. */
  readonly syntax: TemplateSyntax;
  /** The template's source. */
  readonly source: string;
  /**
   * The fields the template reads from the data, each once, in order: as written for a field
   * of the data, `list[].field` for a field of a loop's items (`lines[].price`).
   */
  readonly fields: readonly string[];
  /** The partials it includes, directly or through another partial, each once. */
  readonly partials: readonly string[];
  /** Renders the template with a data object. */
  render: (
    data: Readonly<Record<string, unknown>>,
    options?: RenderOptions
  ) => RenderResult;
};

const DEFAULT_MAX_LENGTH = 10_000_000;
const MODES: ReadonlySet<string> = new Set(["html", "text"]);
const SYNTAXES: ReadonlySet<string> = new Set(["full", "fields"]);
const FILTER_NAME = /^\p{L}[\p{L}\p{N}_]*$/u;
const PARTIAL_NAME = /^[\p{L}\p{N}_-]+$/u;

// The Turkish formatters app-kit already made, gathered into one Format: nothing is created
// when the package is imported.
const DEFAULT_FORMAT: Format = {
  formatScaled,
  formatQuantity,
  formatKurus,
  formatMoney,
  formatPrice,
  formatRate,
  formatPct,
  formatPpm,
  formatDay,
  formatDateTime,
  formatRelativeDay,
  formatBytes,
};

const checkFilters = (
  filters: unknown
): Readonly<Record<string, TemplateFilter>> => {
  if (filters === undefined) return {};
  if (!isContainer(filters) || Array.isArray(filters))
    throw new TypeError(
      "compileTemplate: filters must be an object of functions by name"
    );
  for (const [name, filter] of Object.entries(filters)) {
    if (!FILTER_NAME.test(name))
      throw new TypeError(
        `compileTemplate: "${name}" is not a format name (a letter, then letters, digits and _)`
      );
    if (Object.hasOwn(BUILTIN_FILTERS, name))
      throw new TypeError(
        `compileTemplate: "${name}" is a built-in format; give the program's own another name`
      );
    if (typeof filter !== "function")
      throw new TypeError(
        `compileTemplate: filter "${name}" is not a function`
      );
  }
  // A copy: a program that changes its object afterwards cannot take a checked format away.
  return Object.freeze({ ...filters }) as Readonly<
    Record<string, TemplateFilter>
  >;
};

const checkPartials = (partials: unknown): Readonly<Record<string, string>> => {
  if (partials === undefined) return {};
  if (!isContainer(partials) || Array.isArray(partials))
    throw new TypeError(
      "compileTemplate: partials must be an object of template sources by name"
    );
  for (const [name, source] of Object.entries(partials)) {
    if (!PARTIAL_NAME.test(name))
      throw new TypeError(
        `compileTemplate: "${name}" is not a partial name (letters, digits, _ and -)`
      );
    if (typeof source !== "string")
      throw new TypeError(`compileTemplate: partial "${name}" is not a string`);
  }
  return partials as Readonly<Record<string, string>>;
};

const checkRequired = (
  required: unknown
): readonly { field: string; label: string }[] => {
  if (required === undefined) return [];
  if (!Array.isArray(required))
    throw new TypeError(
      "render: required must be a list of field names or { field, label }"
    );
  return required.map((entry: unknown) => {
    if (typeof entry === "string" && entry !== "")
      return { field: entry, label: entry };
    if (
      isContainer(entry) &&
      !Array.isArray(entry) &&
      typeof entry.field === "string" &&
      entry.field !== "" &&
      typeof entry.label === "string"
    )
      return { field: entry.field, label: entry.label || entry.field };
    throw new TypeError(
      "render: each required field is a name or { field, label }"
    );
  });
};

/** Whether a required field's value leaves the document without it. */
const isBlank = (value: unknown): boolean =>
  value === NOT_FOUND ||
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/** Every node of a list, blocks entered, in order. */
const eachNode = function* (
  nodes: readonly TemplateNode[]
): Generator<TemplateNode> {
  for (const node of nodes) {
    yield node;
    if (node.kind === "if") {
      yield* eachNode(node.then);
      yield* eachNode(node.otherwise);
    } else if (node.kind === "each") {
      yield* eachNode(node.body);
      yield* eachNode(node.otherwise);
    }
  }
};

/** Checks the formats of an output: known, with the number and kind of values they take. */
const checkOutputFilters = (
  node: OutputNode,
  filters: Readonly<Record<string, TemplateFilter>>,
  fail: Fail
): void => {
  for (const filter of node.filters) {
    if (!Object.hasOwn(BUILTIN_FILTERS, filter.name)) {
      if (!Object.hasOwn(filters, filter.name))
        fail("unknown-filter", filter.offset, filter.name);
      continue;
    }
    const builtin = BUILTIN_FILTERS[filter.name] as BuiltinFilter;
    const fits =
      filter.args.length >= builtin.required &&
      filter.args.length <= builtin.args.length &&
      filter.args.every(
        (arg, index) =>
          arg.kind === "path" ||
          fitsArgument(builtin.args[index] as ArgumentSpec, arg.value)
      );
    if (!fits) fail("invalid-argument", filter.offset, filter.name);
  }
};

/**
 * Parses and checks a template once: its syntax, its formats and the partials it includes.
 * Throws a `TemplateError` with a Turkish message and the position for a template that cannot
 * be rendered, and a `TypeError` for options that are a program's mistake.
 */
const compileTemplate = (
  source: string,
  options: CompileOptions = {}
): CompiledTemplate => {
  if (typeof source !== "string")
    throw new TypeError(
      `compileTemplate: expected the template's source as a string, received ${source === null ? "null" : typeof source}`
    );
  const mode = options.mode ?? "html";
  if (!MODES.has(mode))
    throw new RangeError(
      `compileTemplate: mode must be "html" or "text", received ${String(mode)}`
    );
  const syntax = options.syntax ?? "full";
  if (!SYNTAXES.has(syntax))
    throw new RangeError(
      `compileTemplate: syntax must be "full" or "fields", received ${String(syntax)}`
    );
  const filters = checkFilters(options.filters);
  const ownPartials = checkPartials(options.partials);
  const environment = conditionEnvironment(options.conditions);
  const texts = mergeTexts(DOC_TEMPLATE_TEXTS, options.texts);

  const failAt =
    (site: ErrorSite): Fail =>
    (code, offset, subject = null, detail = "") => {
      throw templateError(site, code, offset, subject, detail);
    };
  const parse = (origin: Origin): TemplateNode[] => {
    if (syntax === "fields") return parseFields(origin.source);
    const fail: Fail = failAt({ ...origin, texts });
    const nodes = parseTemplate(origin.source, fail, (expression, offset) =>
      compileCondition(expression, offset, environment, fail)
    );
    for (const node of eachNode(nodes))
      if (node.kind === "output") checkOutputFilters(node, filters, fail);
    return nodes;
  };

  const main: Origin = { source, partial: null };
  const nodes = parse(main);
  const partials = new Map<string, ProgramPartial>();
  // Depth first: a partial met again while it is still being read includes itself.
  const reading: string[] = [];
  const include = (from: readonly TemplateNode[], origin: Origin): void => {
    const fail: Fail = failAt({ ...origin, texts });
    for (const node of eachNode(from)) {
      if (node.kind !== "partial") continue;
      if (reading.includes(node.name))
        fail(
          "partial-cycle",
          node.offset,
          [...reading.slice(reading.indexOf(node.name)), node.name].join(" → ")
        );
      if (partials.has(node.name)) continue;
      if (!Object.hasOwn(ownPartials, node.name)) {
        if (!Object.hasOwn(COMPANY_PARTIALS, node.name))
          fail("unknown-partial", node.offset, node.name);
        partials.set(node.name, {
          nodes: [],
          origin: { source: "", partial: node.name },
          builtin: COMPANY_PARTIALS[node.name] as CompanyPartial,
        });
        continue;
      }
      const partialOrigin: Origin = {
        source: ownPartials[node.name] as string,
        partial: node.name,
      };
      const partialNodes = parse(partialOrigin);
      reading.push(node.name);
      include(partialNodes, partialOrigin);
      reading.pop();
      partials.set(node.name, { nodes: partialNodes, origin: partialOrigin });
    }
  };
  include(nodes, main);

  const program: Program = { mode, nodes, main, partials, filters, texts };
  return Object.freeze({
    mode,
    syntax,
    source,
    fields: Object.freeze(fieldsOf(nodes, partials)),
    partials: Object.freeze([...partials.keys()]),
    render: (
      data: Readonly<Record<string, unknown>>,
      renderOptions: RenderOptions = {}
    ): RenderResult => {
      if (!isContainer(data) || Array.isArray(data))
        throw new TypeError(
          "render: expected the data as a plain object of fields"
        );
      const missing = renderOptions.missing ?? "empty";
      if (missing !== "empty" && missing !== "keep")
        throw new RangeError(
          `render: missing must be "empty" or "keep", received ${String(missing)}`
        );
      const { maxLength, today } = renderOptions;
      for (const { field, label } of checkRequired(renderOptions.required)) {
        const path = { text: field, segments: field.split("."), meta: null };
        if (!isBlank(resolvePath(path, data, null))) continue;
        const tag = [...eachNode(nodes)].find(
          (node) => node.kind === "output" && node.path.text === field
        );
        throw templateError(
          { ...main, texts },
          "required-empty",
          tag === undefined ? 0 : (tag as OutputNode).offset,
          field,
          label
        );
      }
      return renderProgram(program, data, {
        today,
        format: renderOptions.format ?? DEFAULT_FORMAT,
        keep: missing === "keep",
        // A limit that is not a positive whole number falls back to the documented default.
        maxLength:
          typeof maxLength === "number" &&
          Number.isSafeInteger(maxLength) &&
          maxLength > 0
            ? maxLength
            : DEFAULT_MAX_LENGTH,
      });
    },
  });
};

/** The fields a template reads, following its loops and partials. */
const fieldsOf = (
  nodes: readonly TemplateNode[],
  partials: ReadonlyMap<string, ProgramPartial>
): string[] => {
  const fields = new Set<string>();
  // A loop over a loop value (`{{#each @count as x}}`) reads nothing of the data: its items
  // have no field name.
  type Alias = { alias: string; field: string | null; parent: Alias | null };
  const fieldOf = (path: FieldPath, aliases: Alias | null): string | null => {
    if (path.meta !== null) return null;
    const [head, ...rest] = path.segments;
    for (let loop = aliases; loop !== null; loop = loop.parent) {
      if (loop.alias === head)
        return loop.field === null
          ? null
          : rest.length === 0
            ? `${loop.field}[]`
            : `${loop.field}[].${rest.join(".")}`;
    }
    return path.text;
  };
  const add = (path: FieldPath, aliases: Alias | null): string | null => {
    const field = fieldOf(path, aliases);
    if (field !== null) fields.add(field);
    return field;
  };
  const visit = (
    list: readonly TemplateNode[],
    aliases: Alias | null
  ): void => {
    for (const node of list) {
      switch (node.kind) {
        case "text":
          break;
        case "output":
          add(node.path, aliases);
          for (const filter of node.filters)
            for (const path of pathArguments(filter.args)) add(path, aliases);
          break;
        case "if":
          if (node.test.kind === "field") add(node.test.path, aliases);
          else
            for (const variable of node.test.variables)
              add(variable.path, aliases);
          visit(node.then, aliases);
          visit(node.otherwise, aliases);
          break;
        case "each": {
          const field = add(node.path, aliases);
          visit(node.body, { alias: node.alias, field, parent: aliases });
          visit(node.otherwise, aliases);
          break;
        }
        default: {
          const partial = partials.get(node.name) as ProgramPartial;
          for (const field of partial.builtin?.fields ?? [])
            add(parsePath(field) as FieldPath, aliases);
          visit(partial.nodes, aliases);
        }
      }
    }
  };
  visit(nodes, null);
  return [...fields];
};

/** Compiles and renders in one step, for a template rendered once. */
const renderTemplate = (
  source: string,
  data: Readonly<Record<string, unknown>>,
  options: CompileOptions & RenderOptions = {}
): RenderResult => compileTemplate(source, options).render(data, options);

/** The fields a template reads (see `CompiledTemplate.fields`). */
const templateFields = (
  source: string,
  options: CompileOptions = {}
): readonly string[] => compileTemplate(source, options).fields;

export type { CompiledTemplate, CompileOptions, RenderOptions, RequiredField };
export { checkRequired, compileTemplate, renderTemplate, templateFields };
