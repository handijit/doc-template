import { describe, expect, test } from "vitest";

import * as pure from "../lib/index";
import * as react from "../lib/react";
import * as sqlite from "../lib/sqlite";

const names = (module: object): string[] => Object.keys(module).sort();

// The sentinel of the public contract: a name that appears or disappears here is a release
// decision (minor or major), never an accident.
describe("the public API", () => {
  test("sentinel: each entry should export exactly its documented names", () => {
    expect(names(pure)).toEqual(
      [
        "BUILTIN_FILTER_NAMES",
        "DOC_TEMPLATE_TEXTS",
        "DocTemplateStoreError",
        "applyChoices",
        "DEFAULT_DOCUMENT_CHOICE_RULES",
        "DOCUMENT_CHOICES",
        "DOCUMENT_NOTE_LENGTH",
        "isOffered",
        "rulesInUse",
        "shownChoices",
        "FOOTER_PARTIAL",
        "LETTERHEAD_PARTIAL",
        "PAYMENT_PARTIAL",
        "TemplateError",
        "VERIFICATION_CODE_ALPHABET",
        "VERIFICATION_CODE_LENGTH",
        "callListTemplate",
        "checkPublicationNote",
        "checkTemplateDefinition",
        "checkTemplateDraft",
        "compileTemplate",
        "createDocument",
        "createVerificationCode",
        "escapeHtml",
        "formTemplateFields",
        "formatVerificationCode",
        "isVerificationCode",
        "normalizeVerificationCode",
        "lookOf",
        "promissoryNoteFormTemplate",
        "renderDocument",
        "renderDocumentPages",
        "renderStoredForm",
        "renderStoredPages",
        "renderStoredTemplate",
        "renderStoredTemplatePages",
        "renderTemplate",
        "sameTemplateContent",
        "stockLabelFormTemplate",
        "templateFields",
      ].sort()
    );
    expect(names(sqlite)).toEqual(
      [
        "DOC_TEMPLATE_MODULE",
        "DOC_TEMPLATE_SCHEMA_V1_SQL",
        "DOC_TEMPLATE_SCHEMA_VERSION",
        "DOC_TEMPLATE_TABLES",
        "createDocTemplateStore",
        "createOutputs",
        "DOCUMENT_CHOICE_CHANNELS",
        "documentChoiceOps",
        "docTemplateSchemaVersion",
        "migrateDocTemplateSchema",
        "purgePrints",
      ].sort()
    );
    expect(names(react)).toEqual(
      [
        "DOC_TEMPLATE_EDITOR_TEXTS",
        "DocTemplateTextsProvider",
        "TemplateEditor",
        "checkDraft",
        "useDocTemplateTexts",
      ].sort()
    );
  });

  test("the built-in formats should be listed for an editor, frozen", () => {
    expect(pure.BUILTIN_FILTER_NAMES).toEqual([
      "money",
      "amount",
      "price",
      "quantity",
      "scaled",
      "number",
      "rate",
      "pct",
      "ppm",
      "day",
      "datetime",
      "words",
      "upper",
      "lower",
      "title",
      "phone",
      "iban",
      "default",
      "yesno",
      "image",
      "qr",
      "barcode",
      "verification",
      "barchart",
      "linechart",
      "radarchart",
    ]);
    expect(Object.isFrozen(pure.BUILTIN_FILTER_NAMES)).toBe(true);
  });

  test("the built-in partials should be named letterhead, footer and payment", () => {
    expect([
      pure.LETTERHEAD_PARTIAL,
      pure.FOOTER_PARTIAL,
      pure.PAYMENT_PARTIAL,
    ]).toEqual(["letterhead", "footer", "payment"]);
  });
});
