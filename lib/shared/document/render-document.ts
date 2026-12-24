import type {
  CompiledTemplate,
  CompileOptions,
  RenderOptions,
} from "../language/compile";
import { PAPERS } from "@handijitcom/document-theme";

import { compileTemplate } from "../language/compile";
import type { RenderResult } from "../language/render";
import type { DocumentOptions, PrintableDocument } from "./create-document";
import { createDocument, inStyle } from "./create-document";

/** A rendered document and the fields that had no value. */
type RenderedDocument = PrintableDocument & {
  /** The fields that had no value (see `RenderResult.missing`). */
  missing: string[];
};

/** The options of `renderDocument`: the layout, the render, and the compile for a source. */
type RenderDocumentOptions = DocumentOptions & RenderOptions & CompileOptions;

/**
 * Renders an HTML template with the data and lays the result out as a printable document
 * (`createDocument`). The template is a source, compiled here with the compile options, or a
 * template compiled once in `html` mode.
 */
const renderDocument = (
  template: string | CompiledTemplate,
  data: Readonly<Record<string, unknown>>,
  options: RenderDocumentOptions
): RenderedDocument => {
  const compiled =
    typeof template === "string"
      ? compileTemplate(template, options)
      : template;
  if (compiled.mode !== "html")
    throw new TypeError(
      'renderDocument: a document needs a template compiled in "html" mode'
    );
  const { output, missing } = compiled.render(data, options);
  return { ...createDocument(output, options), missing };
};

/** A page of `layPages`. */
type LaidPage = RenderResult & {
  readonly className?: string;
  /** The page's own stylesheet; the document's when it is the same or left out. */
  readonly stylesheet?: string;
};

/**
 * A page of another look than its document's (two documents kept under two versions of the theme,
 * printed together): in a shadow root, where only its own stylesheet reaches it.
 */
const inOwnLook = (
  output: string,
  className: string,
  stylesheet: string,
  { css = "", paper = "A4" }: DocumentOptions
): string => {
  // The sheet's variables stand on the root; a shadow root's own is its host.
  const own = inStyle(stylesheet + css).replaceAll(":root", ":host");
  const classes = `${PAPERS[paper].className} ${className}`.trim();
  return `<template shadowrootmode="open"><style>${own}</style><div class="${classes}">${output}</div></template>`;
};

/** Rendered pages as one document, each on a page of its own; the fields any lacked, each once. */
const layPages = (
  pages: readonly LaidPage[],
  options: DocumentOptions
): RenderedDocument => ({
  ...createDocument(
    pages
      .map(({ output, className = "", stylesheet = options.stylesheet }) =>
        stylesheet === options.stylesheet
          ? `<section class="${`hd-sheet ${className}`.trim()}">${output}</section>`
          : `<section class="hd-sheet">${inOwnLook(output, className, stylesheet, options)}</section>`
      )
      .join(""),
    options
  ),
  missing: [...new Set(pages.flatMap((page) => page.missing))],
});

/**
 * Renders an HTML template once per record and lays the results out as one printable
 * document, each record on a page of its own (`hd-sheet`): the cards of a class on a card
 * printer, the receipts of a day, the letters of a mailing. `missing` lists the fields any
 * record lacked, each once. A required field (`required`) that is empty in any record stops
 * the whole document.
 */
const renderDocumentPages = (
  template: string | CompiledTemplate,
  records: readonly Readonly<Record<string, unknown>>[],
  options: RenderDocumentOptions
): RenderedDocument => {
  if (!Array.isArray(records) || records.length === 0)
    throw new TypeError(
      "renderDocumentPages: expected a list of at least one record"
    );
  const compiled =
    typeof template === "string"
      ? compileTemplate(template, options)
      : template;
  if (compiled.mode !== "html")
    throw new TypeError(
      'renderDocumentPages: a document needs a template compiled in "html" mode'
    );
  return layPages(
    records.map((record) => compiled.render(record, options)),
    options
  );
};

export type { RenderDocumentOptions, RenderedDocument };
export { layPages, renderDocument, renderDocumentPages };
