import { defineTable, schemaTable } from "@handijitcom/data";

const PREFIX = "doctemplate_";

// The template store's tables as `@handijitcom/data`'s table registry knows them (data contract
// §1, §14): the class of each, its columns with their types and the business keys. The store,
// the sync and the export archive read these declarations;
// `DOC_TEMPLATE_SCHEMA_V1_SQL` makes the same tables.

const template = /* @__PURE__ */ defineTable({
  name: "doctemplate_template",
  prefix: PREFIX,
  class: "main",
  columns: {
    key: { type: "text", businessKey: true, specName: "anahtar" },
    name: { type: "text", specName: "ad" },
    kind: { type: "text", specName: "tur" },
    builtin: { type: "boolean", specName: "programla_gelen" },
    draft_source: { type: "text", specName: "taslak" },
    draft_css: { type: "text", specName: "taslak_stil" },
    draft_layout: { type: "json", specName: "taslak_kagit" },
    draft_required: { type: "json", specName: "taslak_zorunlu_alanlar" },
    // The institution's own text for each required field (K5), by field.
    draft_values: { type: "json", specName: "taslak_kurum_metinleri" },
  },
  search: ["key", "name"],
  description:
    "A document template (belge şablonu): its key, name and kind, and the draft the user edits; what is in print is its latest revision.",
});

const revision = /* @__PURE__ */ defineTable({
  name: "doctemplate_revision",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    template_id: {
      type: "id",
      references: "doctemplate_template",
      specName: "sablon_id",
    },
    revision_no: { type: "integer", specName: "surum_no" },
    // Unique: two files that published the same revision number offline meet as a recorded
    // conflict (§11.5), never as a failed constraint.
    revision_key: { type: "text", businessKey: true },
    source: { type: "text", specName: "sablon" },
    css: { type: "text", specName: "stil" },
    layout: { type: "json", specName: "kagit" },
    required: { type: "json", specName: "zorunlu_alanlar" },
    field_values: { type: "json", specName: "kurum_metinleri" },
    note: { type: "text", nullable: true, specName: "yayin_notu" },
    published_by: { type: "text", nullable: true, specName: "yayimlayan" },
  },
  description:
    "A published revision (yayımlanmış sürüm) of a template, kept for good: a document records the revision it was printed with.",
});

/** The module's tables, as `@handijitcom/data`'s registry reads them. */
const DOC_TEMPLATE_TABLES = Object.freeze({
  template,
  revision,
  schema: schemaTable(PREFIX),
});

export { DOC_TEMPLATE_TABLES };
