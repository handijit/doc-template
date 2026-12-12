import { createTextsContext } from "@handijitcom/app-kit/react";
import { DOC_TEMPLATE_TEXTS } from "@handijitcom/doc-template";
import type { DocTemplateTexts } from "@handijitcom/doc-template";
import type { PaperName } from "@handijitcom/document-theme";

/** The template editor's own words. `{name}` placeholders are filled by the editor. */
type DocTemplateEditorTexts = {
  /** The draft's badge. */
  draft: string;
  /** The badge of a template in print: `{revision}`. */
  published: string;
  /** The badge of a draft that differs from the revision in print. */
  unpublished: string;
  /** The badge of a template never published. */
  neverPublished: string;
  source: string;
  css: string;
  paper: string;
  /** The list of the data's fields. */
  fields: string;
  /** The list of the formats. */
  formats: string;
  /** A field or format button's accessible name: `{name}`. */
  insert: string;
  preview: string;
  /** The preview frame's accessible name: `{name}`. */
  previewTitle: string;
  /** Under the preview: `{fields}`. */
  missing: string;
  /** The fields that must be filled, and why. */
  required: string;
  requiredHint: string;
  /** Under the required fields' boxes: where their text comes from. */
  requiredValueHint: string;
  goToError: string;
  save: string;
  publish: string;
  discard: string;
  /** The publication note's label. */
  note: string;
  revisions: string;
  /** A revision in the list: `{revision}`, `{date}`. */
  revision: string;
  restore: string;
  noRevisions: string;
  /** The papers' names. */
  /** The papers' names (`@handijitcom/document-theme`'s). */
  papers: Record<PaperName, string>;
};

/** The Turkish defaults of the editor's words. */
const DOC_TEMPLATE_EDITOR_TEXTS: DocTemplateEditorTexts = {
  draft: "Taslak",
  published: "Yayımda: sürüm {revision}",
  unpublished: "Yayımlanmamış değişiklik var",
  neverPublished: "Henüz yayımlanmadı",
  source: "Şablon",
  css: "Stil (CSS)",
  paper: "Kâğıt",
  fields: "Alanlar",
  formats: "Biçimler",
  insert: "“{name}” ekle",
  preview: "Önizleme",
  previewTitle: "{name} önizlemesi",
  missing: "Örnek veride değeri olmayan alanlar: {fields}",
  required: "Zorunlu alanlar",
  requiredHint: "Bu alanlar boşken belge basılmaz.",
  requiredValueHint:
    "Kurumunuzun metnini kutuya yazın; yayımlayınca her belgeye basılır. Yazdırılan kayıtta bu alanın değeri varsa o kullanılır.",
  goToError: "Hataya git",
  save: "Taslağı kaydet",
  publish: "Yayımla",
  discard: "Taslağı at",
  note: "Yayın notu",
  revisions: "Sürümler",
  revision: "Sürüm {revision} · {date}",
  restore: "Taslağa al",
  noRevisions: "Henüz yayımlanmış bir sürüm yok.",
  papers: {
    A4: "A4",
    "A4-landscape": "A4 yatay",
    A5: "A5",
    "A5-landscape": "A5 yatay",
    "receipt-80": "80 mm fiş",
    "receipt-58": "58 mm fiş",
    "card-cr80": "Kart (CR80)",
    "card-cr80-portrait": "Kart (CR80, dikey)",
    "label-35x70": "Anahtar etiketi 35 × 70 mm",
    "label-40x30": "Etiket 40 × 30 mm",
    "label-50x30": "Etiket 50 × 30 mm",
    "label-60x40": "Bakım etiketi 60 × 40 mm",
    "label-100x50": "Etiket 100 × 50 mm",
  },
};

/** What the editor reads: the package's words (the template errors it shows) and its own. */
type EditorTexts = DocTemplateTexts & { editor: DocTemplateEditorTexts };

// The one text pattern of every package (app-kit's `createTextsContext`): a provider lays a
// program's words over the defaults, and the editor reads them where it renders. The template
// errors it shows come from the same words as the store's.
const { TextsProvider, useTexts } = createTextsContext<EditorTexts>(
  { ...DOC_TEMPLATE_TEXTS, editor: DOC_TEMPLATE_EDITOR_TEXTS },
  { name: "DocTemplateTexts" }
);

/** Gives the template editors below it the program's words, laid over the defaults. */
const DocTemplateTextsProvider = TextsProvider;

/** The texts of the nearest `DocTemplateTextsProvider`, or the defaults. */
const useDocTemplateTexts = useTexts;

export type { DocTemplateEditorTexts, EditorTexts };
export {
  DOC_TEMPLATE_EDITOR_TEXTS,
  DocTemplateTextsProvider,
  useDocTemplateTexts,
};
