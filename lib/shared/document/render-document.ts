import type {
  CompiledTemplate,
  CompileOptions,
  RenderOptions,
} from "../language/compile";
import { compileTemplate } from "../language/compile";
import type { DocumentOptions, PrintableDocument } from "./create-document";
import { createDocument } from "./create-document";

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
  const missing = new Set<string>();
  const body = records
    .map((record) => {
      const result = compiled.render(record, options);
      for (const field of result.missing) missing.add(field);
      return `<section class="hd-sheet">${result.output}</section>`;
    })
    .join("");
  return { ...createDocument(body, options), missing: [...missing] };
};

export type { RenderDocumentOptions, RenderedDocument };
export { renderDocument, renderDocumentPages };
