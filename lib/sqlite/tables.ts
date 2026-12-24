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
    // The institution's own text for each required field, by field.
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

const logo = /* @__PURE__ */ defineTable({
  name: "doctemplate_logo",
  prefix: PREFIX,
  class: "content",
  columns: {
    hash: { type: "hash" },
    image: { type: "text" },
    created_at: { type: "instant" },
  },
  description:
    "A company logo a kept document was printed with (a data: URL), once per image, keyed by its SHA-256.",
});

const font = /* @__PURE__ */ defineTable({
  name: "doctemplate_font",
  prefix: PREFIX,
  class: "content",
  columns: {
    hash: { type: "hash" },
    source: { type: "text" },
    created_at: { type: "instant" },
  },
  description:
    "A font file the looks of kept documents name (a data: URL), once per file, keyed by its SHA-256.",
});

const look = /* @__PURE__ */ defineTable({
  name: "doctemplate_look",
  prefix: PREFIX,
  class: "content",
  columns: {
    hash: { type: "hash" },
    // Its fonts are named by their digest (`url("font:<hash>")`), the files are `doctemplate_font`'s.
    stylesheet: { type: "text" },
    // The rule of each layout's page, by layout.
    page_rules: { type: "json" },
    created_at: { type: "instant" },
  },
  description:
    "How kept documents look: the stylesheet and the page rules of the program version that first printed them, once per look, keyed by their SHA-256.",
});

const print = /* @__PURE__ */ defineTable({
  name: "doctemplate_print",
  prefix: PREFIX,
  class: "ledger",
  columns: {
    // Unique: `<output>:<record>:<document>`; two files that printed the same document offline
    // meet as a recorded conflict (§11.5).
    print_key: { type: "text", businessKey: true },
    output: { type: "text" },
    record_id: { type: "text" },
    document: { type: "text" },
    data: { type: "json" },
    // The revision each layout is printed with, by paper.
    revisions: { type: "json" },
    logo_hash: {
      type: "hash",
      nullable: true,
      references: "doctemplate_logo",
    },
    // Without one it was kept before looks were: the file's first look is its own.
    look_hash: {
      type: "hash",
      nullable: true,
      references: "doctemplate_look",
    },
  },
  description:
    "A final document as it was first printed (basılmış belge): its data with the company's letterhead, the template revision of every layout and its look; every later printout comes from it.",
});

const choice = /* @__PURE__ */ defineTable({
  name: "doctemplate_choice",
  prefix: PREFIX,
  class: "main",
  columns: {
    // One row, `company`: two files that saved their choices offline meet as a recorded conflict.
    choice_key: { type: "text", businessKey: true },
    choices: { type: "json" },
  },
  description:
    "What the company switches on its documents (belge seçenekleri): logo, phone, signature boxes, VAT column, photos and its note; a kept document has its own copy.",
});

/** The module's tables, as `@handijitcom/data`'s registry reads them. */
const DOC_TEMPLATE_TABLES = Object.freeze({
  template,
  revision,
  logo,
  font,
  look,
  print,
  choice,
  schema: schemaTable(PREFIX),
});

export { DOC_TEMPLATE_TABLES };
