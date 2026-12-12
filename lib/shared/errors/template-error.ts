import { fillText } from "@handijitcom/app-kit";

import type { DocTemplateTexts } from "../texts/texts";

/** What went wrong in a template; the Turkish sentence for each is in `DOC_TEMPLATE_TEXTS.errors`. */
type TemplateErrorCode =
  | "unclosed-tag"
  | "empty-tag"
  | "invalid-expression"
  | "invalid-path"
  | "unknown-block"
  | "unclosed-block"
  | "unexpected-close"
  | "mismatched-close"
  | "unexpected-else"
  | "too-deep"
  | "unknown-filter"
  | "invalid-argument"
  | "unknown-partial"
  | "partial-cycle"
  | "invalid-condition"
  | "invalid-value"
  | "condition-failed"
  | "too-large"
  | "required-empty";

/** Where an error is and what it is about. */
type TemplateErrorDetails = {
  /** The partial whose source holds the error; `null` for the template itself. */
  partial: string | null;
  /** The offset of the tag in that source, in UTF-16 code units (an editor's position). */
  offset: number;
  /** The line of the tag, from 1. */
  line: number;
  /** The column of the tag, from 1, in characters. */
  column: number;
  /** The field, format, block or partial it is about, as written; `null` when none. */
  subject: string | null;
};

/**
 * A template that cannot be compiled, or data it cannot be rendered with. The message is a
 * Turkish sentence for the person who edits the template, with the line and column; `code`
 * and the position are for programs and editors.
 */
class TemplateError extends Error {
  /** What went wrong. */
  readonly code: TemplateErrorCode;
  /** The partial whose source holds the error; `null` for the template itself. */
  readonly partial: string | null;
  /** The offset of the tag in that source, in UTF-16 code units. */
  readonly offset: number;
  /** The line of the tag, from 1. */
  readonly line: number;
  /** The column of the tag, from 1, in characters. */
  readonly column: number;
  /** The field, format, block or partial it is about, as written; `null` when none. */
  readonly subject: string | null;

  constructor(
    code: TemplateErrorCode,
    message: string,
    details: TemplateErrorDetails
  ) {
    super(message);
    this.name = "TemplateError";
    this.code = code;
    this.partial = details.partial;
    this.offset = details.offset;
    this.line = details.line;
    this.column = details.column;
    this.subject = details.subject;
  }
}

/** The line and column, from 1, of an offset in a source; the column counts characters. */
const positionOf = (
  source: string,
  offset: number
): { line: number; column: number } => {
  const before = source.slice(0, offset);
  const lineStart = before.lastIndexOf("\n") + 1;
  return {
    line: before.split("\n").length,
    column: [...before.slice(lineStart)].length + 1,
  };
};

/** Where an error was found: the source it is in and the tag's offset. */
type ErrorSite = {
  /** The source the offset is in. */
  source: string;
  /** The partial that source belongs to; `null` for the template itself. */
  partial: string | null;
  /** The texts of the compile. */
  texts: DocTemplateTexts;
};

/**
 * A `TemplateError` with its Turkish message, at an offset of a source; `detail` fills the
 * message's `{detail}` (a condition's problem in `@handijitcom/formula`'s words).
 */
const templateError = (
  site: ErrorSite,
  code: TemplateErrorCode,
  offset: number,
  subject: string | null = null,
  detail = ""
): TemplateError => {
  const { line, column } = positionOf(site.source, offset);
  const errors = site.texts.errors;
  const where =
    site.partial === null
      ? fillText(errors.position, { line, column })
      : fillText(errors.positionInPartial, {
          partial: site.partial,
          line,
          column,
        });
  const what = fillText(errors[code], { subject: subject ?? "", detail });
  return new TemplateError(code, `${where}: ${what}`, {
    partial: site.partial,
    offset,
    line,
    column,
    subject,
  });
};

export type { ErrorSite, TemplateErrorCode, TemplateErrorDetails };
export { TemplateError, templateError };
