import { fillText } from "@handijitcom/app-kit";
import { ServiceError } from "@handijitcom/data";
import type { FieldIssue, JsonValue } from "@handijitcom/data";

import type { TemplateError } from "../errors/template-error";
import type { DocTemplateTexts } from "../texts/texts";

/** Why the template store refused, in the ORTAK §10 codes. */
type DocTemplateStoreErrorCode =
  "NOT_FOUND" | "CONFLICT" | "INVALID" | "WRONG_STATUS";

/** The refusal's own reason; the Turkish sentence for each is in `DOC_TEMPLATE_TEXTS.store`. */
type DocTemplateRefusal = Exclude<keyof DocTemplateTexts["store"], "fields">;

/** The ORTAK §10 code of each reason; `details.reason` keeps the reason itself. */
const CODES: Readonly<Record<DocTemplateRefusal, DocTemplateStoreErrorCode>> = {
  NOT_FOUND: "NOT_FOUND",
  KEY_TAKEN: "CONFLICT",
  INVALID_INPUT: "INVALID",
  NOT_PUBLISHED: "WRONG_STATUS",
  NO_CHANGES: "WRONG_STATUS",
  BUILTIN: "WRONG_STATUS",
  REQUIRED_FIELD_REMOVED: "INVALID",
  OUTPUT_UNKNOWN: "NOT_FOUND",
  LAYOUT_UNKNOWN: "INVALID",
  MERGE_MIXED: "INVALID",
  EXCEL_UNKNOWN: "INVALID",
  CHOICES_INVALID: "INVALID",
};

/** A refusal's reason: one of `DOC_TEMPLATE_TEXTS.store`, or `TEMPLATE` for the language's own. */
type DocTemplateStoreReason = DocTemplateRefusal | "TEMPLATE";

/**
 * A refusal of the template store: `@handijitcom/data`'s `ServiceError`, so the data process's
 * bridge carries it to a screen with its ORTAK §10 code, its Turkish sentence and the fields to
 * correct. `reason` (also `details.reason`) says which refusal it is: `NOT_FOUND`, `KEY_TAKEN`
 * (`CONFLICT`), `INVALID_INPUT` and `REQUIRED_FIELD_REMOVED` (`INVALID`), `NOT_PUBLISHED`,
 * `NO_CHANGES` and `BUILTIN` (`WRONG_STATUS`), the outputs' `OUTPUT_UNKNOWN` (`NOT_FOUND`),
 * `LAYOUT_UNKNOWN`, `MERGE_MIXED`, `EXCEL_UNKNOWN` and `CHOICES_INVALID` (`INVALID`), and `TEMPLATE` (`INVALID`): a template the
 * language refuses, with its position in `details` (`template`, `line`, `column`, `offset`,
 * `partial`). A stale `version` is `@handijitcom/data`'s `VERSION_CONFLICT`.
 */
class DocTemplateStoreError extends ServiceError<DocTemplateStoreErrorCode> {
  /** Which refusal it is. */
  readonly reason: DocTemplateStoreReason;

  constructor(
    message: string,
    reason: DocTemplateStoreReason,
    {
      fields = [],
      details = {},
    }: {
      fields?: readonly FieldIssue[];
      details?: Readonly<Record<string, JsonValue>>;
    } = {}
  ) {
    super(message, reason === "TEMPLATE" ? "INVALID" : CODES[reason], {
      fields,
      details: { ...details, reason },
    });
    this.name = "DocTemplateStoreError";
    this.reason = reason;
  }

  /** A template the language refuses, as the store's `INVALID` at the field at fault. */
  static fromTemplateError(error: TemplateError): DocTemplateStoreError {
    return new DocTemplateStoreError(error.message, "TEMPLATE", {
      fields: [
        {
          field:
            error.code === "required-empty"
              ? (error.subject as string)
              : "source",
          message: error.message,
        },
      ],
      details: {
        template: error.code,
        partial: error.partial,
        offset: error.offset,
        line: error.line,
        column: error.column,
        subject: error.subject,
      },
    });
  }
}

/** A refusal with its sentence from the texts, `values` filling it and kept in its details. */
const storeError = (
  texts: DocTemplateTexts,
  reason: DocTemplateRefusal,
  values: Readonly<Record<string, string | number>> = {},
  fields: Readonly<Record<string, string>> = {}
): DocTemplateStoreError =>
  new DocTemplateStoreError(fillText(texts.store[reason], values), reason, {
    fields: Object.entries(fields).map(([field, message]) => ({
      field,
      message,
    })),
    details: values,
  });

export type {
  DocTemplateRefusal,
  DocTemplateStoreErrorCode,
  DocTemplateStoreReason,
};
export { DocTemplateStoreError, storeError };
