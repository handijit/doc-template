import type { PaperName } from "@handijitcom/document-theme";

import type {
  TemplateContent,
  TemplateDefinition,
  TemplateLayout,
} from "../../types/store";
import { choiceClasses } from "../document/choices";
import { createDocument, pageRuleOf } from "../document/create-document";
import type { DocumentOptions } from "../document/create-document";
import type { RenderedDocument } from "../document/render-document";
import {
  layPages,
  renderDocument,
  renderDocumentPages,
} from "../document/render-document";
import type {
  CompiledTemplate,
  CompileOptions,
  RenderOptions,
} from "../language/compile";
import { checkRequired, compileTemplate } from "../language/compile";
import { isContainer } from "../language/resolve";
import { formOf } from "../form/check-form";
import type { DocTemplateTexts } from "../texts/texts";
import { storeError } from "./store-error";

// The pure half of the template store: what a definition, a draft and a revision hold, checked
// the same way in the data process (the store) and a renderer (the editor), and how a stored
// template is printed. The store itself, over the program's database, is the `sqlite` entry.

const KEY = /^[a-z0-9][a-z0-9._-]{0,79}$/u;
const KIND = /^[a-z][a-z0-9_]{0,39}$/u;
const NAME_LENGTH = 120;
const NOTE_LENGTH = 500;
/** A required field's value: an institution's whole text (a privacy notice runs to pages). */
const VALUE_LENGTH = 50_000;

/** The checked parts of a definition. */
type CheckedDefinition = {
  key: string;
  name: string;
  kind: string;
  content: TemplateContent;
};

/** Collects what is wrong with each field, then refuses once with all of them. */
const collector = (texts: DocTemplateTexts) => {
  const fields: Record<string, string> = {};
  return {
    fail: (field: keyof DocTemplateTexts["store"]["fields"]): void => {
      fields[field] = texts.store.fields[field];
    },
    done: (): void => {
      if (Object.keys(fields).length > 0)
        throw storeError(texts, "INVALID_INPUT", {}, fields);
    },
  };
};

/** A layout `createDocument` accepts, or `null`. */
const layoutOf = (
  paper: unknown,
  lengthMm: unknown,
  margin: unknown
): TemplateLayout | null => {
  const layout = {
    paper: paper ?? "A4",
    lengthMm: lengthMm ?? null,
    margin: margin ?? null,
  } as TemplateLayout;
  try {
    createDocument("", {
      title: "",
      stylesheet: "",
      paper: layout.paper as PaperName,
      ...(layout.lengthMm === null ? {} : { lengthMm: layout.lengthMm }),
      ...(layout.margin === null ? {} : { margin: layout.margin }),
    });
  } catch {
    return null;
  }
  // A copy: the stored layout never shares an object with the caller's.
  return JSON.parse(JSON.stringify(layout)) as TemplateLayout;
};

/** Values by field, the empty ones left out, in the order of their names (one way to write them). */
const tidyValues = (
  values: Readonly<Record<string, string>>
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== "")
      // An object's keys are never the same twice.
      .sort(([a], [b]) => (a < b ? -1 : 1))
  );

/**
 * A draft's required-field values, checked and tidy. Which fields keep theirs is the store's
 * to say: a built-in template's required fields stay required whatever the draft brings.
 */
const valuesOf = (
  given: unknown,
  check: ReturnType<typeof collector>
): Record<string, string> => {
  if (!isContainer(given) || Array.isArray(given)) {
    check.fail("values");
    return {};
  }
  const entries = Object.entries(given);
  if (
    entries.some(
      ([, value]) => typeof value !== "string" || value.length > VALUE_LENGTH
    )
  ) {
    check.fail("values");
    return {};
  }
  return tidyValues(given as Record<string, string>);
};

type Parts = Pick<TemplateContent, "source" | "css" | "layout">;

/** An HTML template's text, CSS and paper, over `base` for a patch. */
const htmlPartsOf = (
  pick: (name: string, fallback: unknown) => unknown,
  base: TemplateContent | null,
  check: ReturnType<typeof collector>
): Parts => {
  const source = pick("source", base?.source);
  const css = pick("css", base?.css ?? "");
  if (typeof source !== "string") check.fail("source");
  if (typeof css !== "string") check.fail("css");
  const layout = layoutOf(
    pick("paper", base?.layout.paper),
    pick("lengthMm", base?.layout.lengthMm),
    pick("margin", base?.layout.margin)
  );
  if (layout === null) check.fail("layout");
  return {
    source: source as string,
    css: css as string,
    layout: layout as TemplateLayout,
  };
};

/**
 * A form template's parts: no text and no CSS, the paper the form's size. A source, CSS, paper,
 * length or margins given with a form is refused, as is a layout print cannot lay out.
 */
const formPartsOf = (
  given: (name: string) => unknown,
  value: unknown,
  check: ReturnType<typeof collector>
): Parts => {
  const form = formOf(value);
  const stray =
    ["source", "css"].some((name) => (given(name) ?? "") !== "") ||
    ["paper", "lengthMm", "margin"].some((name) => given(name) !== undefined);
  if (form === null || stray) check.fail("form");
  // A refused form never leaves the check; the stand-in only keeps the types whole.
  const kept = form ?? { widthMm: 0, heightMm: 0, items: [] };
  return {
    source: "",
    css: "",
    layout: {
      paper: { widthMm: kept.widthMm, heightMm: kept.heightMm },
      lengthMm: null,
      margin: null,
      form: kept,
    },
  };
};

/** The fields a draft or definition gives, checked into a content (over `base` for a patch). */
const contentOf = (
  input: Readonly<Record<string, unknown>>,
  base: TemplateContent | null,
  check: ReturnType<typeof collector>
): TemplateContent => {
  const pick = (name: string, fallback: unknown): unknown =>
    Object.hasOwn(input, name) ? input[name] : fallback;
  const given = (name: string): unknown => pick(name, undefined) ?? undefined;
  const form = given("form");
  // A template is a form or an HTML document for good: the definition says which.
  const isForm =
    base === null ? form !== undefined : base.layout.form !== undefined;
  const { source, css, layout } = isForm
    ? formPartsOf(given, form ?? base?.layout.form, check)
    : htmlPartsOf(pick, base, check);
  if (!isForm && form !== undefined) check.fail("form");
  let required: TemplateContent["required"] = base?.required ?? [];
  if (Object.hasOwn(input, "required")) {
    try {
      required = checkRequired(input.required ?? []);
    } catch {
      check.fail("required");
    }
  }
  // A definition brings no values: the institution writes its own text.
  const values = base === null ? undefined : pick("values", base.values);
  return {
    source,
    css,
    layout,
    required,
    ...(values === undefined ? {} : { values: valuesOf(values, check) }),
  };
};

const nameOf = (
  value: unknown,
  check: ReturnType<typeof collector>
): string => {
  const name = typeof value === "string" ? value.trim() : "";
  if (name === "" || name.length > NAME_LENGTH) check.fail("name");
  return name;
};

/** A template definition (`install`, `create`), checked; `INVALID_INPUT` with every problem. */
const checkTemplateDefinition = (
  texts: DocTemplateTexts,
  input: TemplateDefinition | Readonly<Record<string, unknown>>
): CheckedDefinition => {
  const check = collector(texts);
  const value = (
    isContainer(input) && !Array.isArray(input) ? input : {}
  ) as Readonly<Record<string, unknown>>;
  const { key, kind } = value;
  if (typeof key !== "string" || !KEY.test(key)) check.fail("key");
  if (typeof kind !== "string" || !KIND.test(kind)) check.fail("kind");
  const name = nameOf(value.name, check);
  const content = contentOf(value, null, check);
  check.done();
  return { key: key as string, name, kind: kind as string, content };
};

/** A change to a draft over its current content, checked; `INVALID_INPUT` with every problem. */
const checkTemplateDraft = (
  texts: DocTemplateTexts,
  current: { name: string; content: TemplateContent },
  patch: unknown
): { name: string; content: TemplateContent } => {
  const check = collector(texts);
  const value = (
    isContainer(patch) && !Array.isArray(patch) ? patch : {}
  ) as Readonly<Record<string, unknown>>;
  const name = Object.hasOwn(value, "name")
    ? nameOf(value.name, check)
    : current.name;
  const content = contentOf(value, current.content, check);
  check.done();
  return { name, content };
};

/** A publication note: trimmed, `null` when empty; `INVALID_INPUT` past 500 characters. */
const checkPublicationNote = (
  texts: DocTemplateTexts,
  note: unknown
): string | null => {
  const check = collector(texts);
  const text = typeof note === "string" ? note.trim() : "";
  if (
    (note !== undefined && note !== null && typeof note !== "string") ||
    text.length > NOTE_LENGTH
  )
    check.fail("note");
  check.done();
  return text === "" ? null : text;
};

/** A content in one way of writing it: no values and empty values are the same. */
const canonical = (content: TemplateContent): string =>
  JSON.stringify([
    content.source,
    content.css,
    content.layout,
    content.required,
    tidyValues(content.values ?? {}),
  ]);

/** Whether two contents print the same. */
const sameTemplateContent = (a: TemplateContent, b: TemplateContent): boolean =>
  canonical(a) === canonical(b);

/** The data under the template's own values: a record's value wins over the institution's. */
const withValues = (
  { content }: { content: TemplateContent },
  data: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> =>
  content.values === undefined || Object.keys(content.values).length === 0
    ? data
    : { ...content.values, ...data };

/** The options of `renderStoredTemplate`: the render and compile options, the document's own. */
type RenderStoredOptions = Omit<
  CompileOptions & RenderOptions,
  "mode" | "syntax"
> &
  Pick<
    DocumentOptions,
    "title" | "stylesheet" | "lang" | "pageNumbers" | "runningHead"
  > &
  Partial<Pick<DocumentLook, "pageRules">>;

/** How the documents of one version of the theme look (a kept document prints with its own). */
type DocumentLook = {
  readonly stylesheet: string;
  /** The rule of each layout's page (`pageRuleOf`), by `layoutKey`. */
  readonly pageRules: Readonly<Record<string, string>>;
};

const layoutKey = ({ paper, lengthMm, margin }: TemplateLayout): string =>
  JSON.stringify([paper, lengthMm, margin]);

/** The layout as `createDocument` takes it. */
const pageOptions = ({ paper, lengthMm, margin }: TemplateLayout) => ({
  paper: paper as PaperName,
  ...(lengthMm === null ? {} : { lengthMm }),
  ...(margin === null ? {} : { margin }),
});

/** Today's look over the given layouts, to keep with a document. */
const lookOf = (
  stylesheet: string,
  layouts: readonly TemplateLayout[]
): DocumentLook => ({
  stylesheet,
  pageRules: Object.fromEntries(
    layouts.map((layout) => [
      layoutKey(layout),
      pageRuleOf(pageOptions(layout)),
    ])
  ),
});

/** The document options of a stored content with the caller's; a form has none. */
const documentOptions = (
  { content }: { content: TemplateContent },
  options: RenderStoredOptions
) => {
  if (content.layout.form !== undefined)
    throw new TypeError(
      "renderStoredTemplate: the template is a pre-printed form; print it with renderStoredForm"
    );
  const { pageRules = {}, ...others } = options;
  const pageRule = pageRules[layoutKey(content.layout)];
  return {
    ...others,
    mode: "html" as const,
    ...pageOptions(content.layout),
    ...(pageRule === undefined ? {} : { pageRule }),
    css: content.css,
    required: [...content.required, ...(options.required ?? [])],
  };
};

/**
 * Prints a stored template (a published revision, or a draft for its preview) with the data:
 * its paper, margins, CSS, required fields and their values (under the data: a record's own
 * value wins), the compile and render options the caller
 * gives (the program's formats, partials, conditions, the company's formatters). A required
 * field that is empty stops it with `required-empty`.
 */
const renderStoredTemplate = (
  stored: { readonly content: TemplateContent },
  data: Readonly<Record<string, unknown>>,
  options: RenderStoredOptions
): RenderedDocument =>
  renderDocument(stored.content.source, withValues(stored, data), {
    ...documentOptions(stored, options),
    className: choiceClasses(data),
  });

/** `renderStoredTemplate` once per record, each on a page of its own (a class's cards). */
const renderStoredTemplatePages = (
  stored: { readonly content: TemplateContent },
  records: readonly Readonly<Record<string, unknown>>[],
  options: RenderStoredOptions
): RenderedDocument =>
  renderDocumentPages(
    stored.content.source,
    records.map((record) => withValues(stored, record)),
    documentOptions(stored, options)
  );

/** A page of `renderStoredPages`: its own content (a revision's) and its data. */
type StoredPage = {
  readonly content: TemplateContent;
  readonly data: Readonly<Record<string, unknown>>;
  /** The look it was kept with; the options' for a page without one. */
  readonly look?: DocumentLook | undefined;
};

/**
 * Pages of one template printed with different contents as one document: each page with its own
 * revision's text, values and required fields (documents kept as they were first printed). The
 * paper and the margins are the first page's; each content's CSS is there once, and a page kept with
 * another look than the first's is drawn with its own.
 */
const renderStoredPages = (
  pages: readonly StoredPage[],
  options: RenderStoredOptions
): RenderedDocument => {
  const [first] = pages;
  if (first === undefined)
    throw new TypeError("renderStoredPages: expected at least one page");
  const compiled = new Map<TemplateContent, CompiledTemplate>();
  const results = pages.map((page) => {
    const given = documentOptions(page, options);
    const template =
      compiled.get(page.content) ?? compileTemplate(page.content.source, given);
    compiled.set(page.content, template);
    return {
      ...template.render(withValues(page, page.data), given),
      className: choiceClasses(page.data),
      stylesheet: (page.look ?? options).stylesheet,
    };
  });
  return layPages(results, {
    ...documentOptions(first, { ...options, ...first.look }),
    css: [...new Set(pages.map((page) => page.content.css))].join("\n"),
  });
};

export type {
  CheckedDefinition,
  DocumentLook,
  RenderStoredOptions,
  StoredPage,
};
export {
  lookOf,
  checkTemplateDefinition,
  checkTemplateDraft,
  checkPublicationNote,
  renderStoredPages,
  renderStoredTemplate,
  renderStoredTemplatePages,
  sameTemplateContent,
};
