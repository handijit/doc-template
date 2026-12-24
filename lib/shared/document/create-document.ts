import { PAPERS, pageStyle } from "@handijitcom/document-theme";
import type { MarginsMm, PaperName } from "@handijitcom/document-theme";

import { escapeHtml } from "../escape/escape-html";

/** How a document is laid out. */
type DocumentOptions = {
  /** The document's title: the PDF's name in a save dialog and the print queue. */
  title: string;
  /**
   * The document stylesheet the print window needs, inlined into the page: `@handijitcom/ui`'s
   * `tokens.css` and `fonts.css` (fonts as `data:` URLs) and `@handijitcom/document-theme`'s
   * `styles.css`. `readDocumentCss()` of `@handijitcom/print/node` reads it once.
   */
  stylesheet: string;
  /** One of `@handijitcom/document-theme`'s papers (default `A4`). */
  paper?: PaperName;
  /** A roll's page length in millimetres (default 297); only with `receipt-80` and `receipt-58`. */
  lengthMm?: number;
  /**
   * The margins in millimetres instead of the paper's (the theme's `pageStyle`): one number for
   * all four sides, or some sides; for paper that comes printed, such as a letterhead.
   */
  margin?: number | Partial<MarginsMm>;
  /** "Sayfa n / m" at the bottom right of every page; sheets only. */
  pageNumbers?: boolean;
  /** The continuation pages' head (the first carries the letterhead); sheets only. */
  runningHead?: string;
  /**
   * The paper's own rule (`pageRuleOf`) instead of today's theme's: a document kept with the look it
   * was first printed with.
   */
  pageRule?: string;
  /** The document's language (default `tr`): hyphenation and the screen reader's voice. */
  lang?: string;
  /** More classes on the page's root (what the company leaves out). */
  className?: string;
  /** More CSS after the theme's, for a template's own classes. */
  css?: string;
};

/** A document ready for `@handijitcom/print/electron`: `printHtmlToPdf(createWindow, document)`. */
type PrintableDocument = {
  widthMm: number;
  /** The page's height; a receipt roll's is its content's unless `lengthMm` said one. */
  heightMm: number | "content";
  /** The whole HTML document. */
  html: string;
};

// Nothing a document needs comes from outside it: no script runs, and an image or a font is
// only one the document carries as a data: URL. A printed page never touches the network.
const CONTENT_SECURITY_POLICY =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
const LANG = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;

// A stylesheet cannot be closed from inside: `</style` is the one sequence that would.
const inStyle = (css: string): string => css.replace(/<\//g, "<\\/");

/** The theme's rule of a document's paper: its size, margins, page numbers and running head. */
const pageRuleOf = ({
  paper = "A4",
  lengthMm,
  margin,
  pageNumbers,
  runningHead,
}: Pick<
  DocumentOptions,
  "paper" | "lengthMm" | "margin" | "pageNumbers" | "runningHead"
>): string =>
  pageStyle(paper, {
    ...(lengthMm === undefined ? {} : { lengthMm }),
    ...(margin === undefined ? {} : { margins: margin }),
    ...(pageNumbers === undefined ? {} : { pageNumbers }),
    ...(runningHead === undefined ? {} : { runningHead }),
  });

/**
 * A whole printable HTML document around a body of HTML (a template's output) in the corporate
 * look of `@handijitcom/document-theme`: the paper's page size and margins (`pageStyle`), its
 * classes on the body, the theme's stylesheet (`options.stylesheet`), and a content security
 * policy that lets no script run and nothing load. Hand the result to
 * `@handijitcom/print/electron`.
 *
 * The body is written as it is: give it a template's output, or HTML whose values went
 * through `escapeHtml`.
 */
const createDocument = (
  body: string,
  options: DocumentOptions
): PrintableDocument => {
  if (typeof body !== "string")
    throw new TypeError(
      "createDocument: expected the body as a string of HTML"
    );
  if (typeof options !== "object" || options === null)
    throw new TypeError(
      "createDocument: options with a title and the stylesheet are required"
    );
  const {
    title,
    stylesheet,
    paper = "A4",
    lengthMm,
    pageRule,
    lang = "tr",
    css = "",
    className = "",
  } = options;
  if (typeof title !== "string")
    throw new TypeError("createDocument: title must be a string");
  if (typeof stylesheet !== "string")
    throw new TypeError(
      "createDocument: stylesheet must be the document stylesheet (readDocumentCss of @handijitcom/print/node)"
    );
  if (typeof paper !== "string" || !Object.hasOwn(PAPERS, paper))
    throw new RangeError(
      `createDocument: unknown paper "${String(paper)}"; use one of ${Object.keys(PAPERS).join(", ")}`
    );
  if (typeof lang !== "string" || !LANG.test(lang))
    throw new RangeError(
      `createDocument: lang must be a language tag such as "tr", received ${String(lang)}`
    );
  if (typeof css !== "string")
    throw new TypeError("createDocument: css must be a string");
  const spec = PAPERS[paper];
  // The theme checks the length, the margins, the page numbers and the running head against the
  // paper.
  const page = pageRule === undefined ? pageRuleOf(options) : inStyle(pageRule);
  const html = [
    `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${CONTENT_SECURITY_POLICY}">`,
    `<title>${escapeHtml(title)}</title>`,
    `<style>${inStyle(stylesheet)}${page}${inStyle(css)}</style></head>`,
    `<body class="${escapeHtml(`${spec.className} ${className}`.trim())}">${body}</body></html>`,
  ].join("");
  return {
    html,
    widthMm: spec.widthMm,
    heightMm: lengthMm ?? (spec.kind === "roll" ? "content" : spec.heightMm),
  };
};

export type { DocumentOptions, PrintableDocument };
export { createDocument, inStyle, pageRuleOf };
