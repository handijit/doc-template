import { DatabaseSync } from "node:sqlite";

import {
  migrateDataTables,
  savepointTransaction,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  checkTemplateDraft,
  DOC_TEMPLATE_TEXTS,
  sameTemplateContent,
} from "../../lib/index";
import type { TemplateContent, DocTemplateStoreError } from "../../lib/index";
import {
  DOC_TEMPLATE_SCHEMA_VERSION,
  docTemplateSchemaVersion,
  migrateDocTemplateSchema,
} from "../../lib/sqlite";
import { openDb } from "../support/store";

// The institution's own text for each required field (K5): kept tidy in the draft, refused when
// it is not text or runs past 50,000 characters.
const texts = DOC_TEMPLATE_TEXTS;
const CONTENT: TemplateContent = {
  source: "<p>{{kurum_metni}}</p>{{imza}}",
  css: "",
  layout: { paper: "A4", lengthMm: null, margin: null },
  required: [
    { field: "kurum_metni", label: "Kurumunuzun metni" },
    { field: "imza", label: "İmza" },
  ],
  values: {},
};
const current = { name: "Rıza", content: CONTENT };

const refusedFields = (patch: unknown): string[] => {
  try {
    checkTemplateDraft(texts, current, patch);
  } catch (error) {
    return (error as DocTemplateStoreError).fields.map(({ field }) => field);
  }
  return [];
};

describe("the required fields' values", () => {
  test("empty ones are left out and the rest written in the order of their names", () => {
    const { content } = checkTemplateDraft(texts, current, {
      values: { kurum_metni: "Metin", imza: "Müdür", z: "3", bos: "", a: "1" },
    });
    expect(Object.entries(content.values ?? {})).toEqual([
      ["a", "1"],
      ["imza", "Müdür"],
      ["kurum_metni", "Metin"],
      ["z", "3"],
    ]);
    // No values and empty values print the same.
    expect(
      sameTemplateContent(
        { ...CONTENT, values: { imza: "" } },
        { ...CONTENT, values: undefined as never }
      )
    ).toBe(true);
  });

  test("values that are not an object of texts, or a text too long, are refused", () => {
    for (const values of [
      null,
      [],
      "x",
      { imza: 1 },
      { imza: "x".repeat(50_001) },
    ])
      expect(refusedFields({ values })).toEqual(["values"]);
    expect(refusedFields({ values: { imza: "x".repeat(50_000) } })).toEqual([]);
  });
});

describe("the store's schema version", () => {
  test("0 before the migration, the package's version after it", () => {
    const bare = new DatabaseSync(":memory:");
    migrateDataTables(bare);
    expect(docTemplateSchemaVersion(bare)).toBe(0);
    expect(DOC_TEMPLATE_SCHEMA_VERSION).toBe(1);
    expect(docTemplateSchemaVersion(openDb())).toBe(1);
    // In the host's own transaction, once; a second run changes nothing.
    let calls = 0;
    const savepoint = savepointTransaction(bare);
    const transaction = <T>(work: () => T): T => {
      calls += 1;
      return savepoint(work);
    };
    expect(migrateDocTemplateSchema(bare, { transaction })).toEqual({
      from: 0,
      to: 1,
    });
    expect(migrateDocTemplateSchema(bare)).toEqual({ from: 1, to: 1 });
    expect(calls).toBeGreaterThan(0);
  });
});
