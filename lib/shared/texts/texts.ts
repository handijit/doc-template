// Every sentence the package shows a user, in one place: template errors (the person who edits
// a template reads them), the words a boolean prints as and the template store's refusals. The template editor's own words are its entry's
// (`DOC_TEMPLATE_EDITOR_TEXTS` of `@handijitcom/doc-template/react`). A program
// changes the words it wants through the `texts` option (`mergeTexts` of @handijitcom/app-kit);
// the codes on `TemplateError` stay for programs.

/** The words of `@handijitcom/doc-template`. `{name}` placeholders are filled by the package. */
type DocTemplateTexts = {
  /** Template errors: where, and what is wrong. */
  errors: {
    /** Where an error is: `{line}` and `{column}` count from 1. */
    position: string;
    /** Where an error is inside a partial: `{partial}`, `{line}`, `{column}`. */
    positionInPartial: string;
    /** `{{` without `}}`. */
    "unclosed-tag": string;
    /** `{{ }}`. */
    "empty-tag": string;
    /** A tag that is not a field, a block, `else`, a partial or a comment: `{subject}` is the tag. */
    "invalid-expression": string;
    /** A field name that cannot be: `{subject}`. */
    "invalid-path": string;
    /** `{{#…}}` other than `if`, `unless` and `each`: `{subject}`. */
    "unknown-block": string;
    /** A block left open at the end: `{subject}` is the block. */
    "unclosed-block": string;
    /** A closing tag with no block open: `{subject}`. */
    "unexpected-close": string;
    /** A closing tag for another block: `{subject}` is the block that is open. */
    "mismatched-close": string;
    /** `else` outside a block, a second `else`, or `else if` inside `each`. */
    "unexpected-else": string;
    /** Blocks nested deeper than the limit: `{subject}` is the limit. */
    "too-deep": string;
    /** A format the package and the program do not know: `{subject}`. */
    "unknown-filter": string;
    /** A format given the wrong number or kind of values: `{subject}`. */
    "invalid-argument": string;
    /** A partial that does not exist: `{subject}`. */
    "unknown-partial": string;
    /** Partials that include each other: `{subject}` is the chain. */
    "partial-cycle": string;
    /** A condition expression `@handijitcom/formula` refuses: `{subject}` is the expression, `{detail}` formula's sentence. */
    "invalid-condition": string;
    /** A value a field, a format or a list cannot use: `{subject}`. */
    "invalid-value": string;
    /** A condition expression the data makes fail (a division by zero): `{subject}`, `{detail}` formula's sentence. */
    "condition-failed": string;
    /** A result longer than the limit: `{subject}` is the limit. */
    "too-large": string;
    /** A field the document cannot be printed without is empty (the institution's own text): `{subject}` is the field, `{detail}` its label. */
    "required-empty": string;
  };
  /** What a yes/no value prints as. */
  values: {
    /** `true`. */
    yes: string;
    /** `false`. */
    no: string;
  };
  /** The store's own publication notes. */
  publication: {
    /**
     * A built-in template's new text a program update published (`install`); a template whose
     * later publications all carry it is still the program's own.
     */
    programUpdate: string;
  };
  /** The words of `callListTemplate`. */
  callList: {
    /** The template's name. */
    name: string;
    /** The section's heading above the list. */
    heading: string;
    /** The column headings; `account` is the person the program calls (müşteri, danışan, veli). */
    account: string;
    phone: string;
    subject: string;
    dueOn: string;
    note: string;
    /** Printed when no row is to be called. */
    empty: string;
    /** The line under the list. */
    hint: string;
  };
  /** The words of `createOutputs`. */
  outputs: {
    /** The title of documents with different titles printed as one: `{title}` the first, `{count}` the others. */
    merged: string;
  };
  /** The template store's refusals (`DocTemplateStoreError`): `{key}`, `{name}`, `{label}`, `{output}`, `{layout}` filled where given. */
  store: {
    NOT_FOUND: string;
    KEY_TAKEN: string;
    INVALID_INPUT: string;
    NOT_PUBLISHED: string;
    NO_CHANGES: string;
    BUILTIN: string;
    REQUIRED_FIELD_REMOVED: string;
    /** An output no provider is registered for: `{output}` (`createOutputs`). */
    OUTPUT_UNKNOWN: string;
    /** A layout the output does not have: `{output}`, `{layout}`. */
    LAYOUT_UNKNOWN: string;
    /** Records of different outputs or layouts asked as one file. */
    MERGE_MIXED: string;
    /** An output with no Excel file: `{output}`. */
    EXCEL_UNKNOWN: string;
    /** Document choices that are not a yes, a no or a note short enough: `{length}`. */
    CHOICES_INVALID: string;
    /** What is wrong with a field of the input, by field. */
    fields: {
      key: string;
      name: string;
      kind: string;
      source: string;
      css: string;
      layout: string;
      required: string;
      values: string;
      note: string;
      form: string;
    };
  };
};

/** The Turkish defaults of every text the package shows. */
const DOC_TEMPLATE_TEXTS: DocTemplateTexts = {
  errors: {
    position: "Satır {line}, sütun {column}",
    positionInPartial: "“{partial}” parçası, satır {line}, sütun {column}",
    "unclosed-tag": "“{{” ile açılan etiket “}}” ile kapanmıyor.",
    "empty-tag": "Etiketin içi boş.",
    "invalid-expression": "“{subject}” etiketi anlaşılamadı.",
    "invalid-path":
      "“{subject}” geçerli bir alan adı değil. Alan adı harf, rakam, “_” ve “-” içerir; parçalar noktayla ayrılır.",
    "unknown-block":
      "“{subject}” diye bir blok yok. Bloklar: #if, #unless, #each.",
    "unclosed-block":
      "“{subject}” bloğu kapatılmamış: “{{/{subject}}}” ekleyin.",
    "unexpected-close": "“{subject}” kapanışının açılışı yok.",
    "mismatched-close": "Açık olan blok “{subject}”; önce onu kapatın.",
    "unexpected-else":
      "“else” burada kullanılamaz: bir #if, #unless ya da #each bloğunda bir kez yer alır; #each içinde “else if” olmaz.",
    "too-deep": "Bloklar en çok {subject} kat iç içe olabilir.",
    "unknown-filter": "“{subject}” diye bir biçim yok.",
    "invalid-argument": "“{subject}” biçimine verilen değerler uygun değil.",
    "unknown-partial": "“{subject}” diye bir parça yok.",
    "partial-cycle": "Parçalar birbirini içeriyor: {subject}.",
    "invalid-condition": "“{subject}” koşulu yazılamıyor: {detail}",
    "invalid-value": "“{subject}” için gelen değer kullanılamıyor.",
    "condition-failed": "“{subject}” koşulu hesaplanamadı: {detail}",
    "too-large": "Belge {subject} karakter sınırını aşıyor.",
    "required-empty":
      "“{detail}” boş. Bu alana kurumunuzun metnini yazmadan belge basılamaz.",
  },
  values: {
    yes: "Evet",
    no: "Hayır",
  },
  publication: {
    programUpdate: "Programın yeni sürümüyle gelen metin.",
  },
  callList: {
    name: "Arama listesi",
    heading: "ARANACAK MÜŞTERİLER",
    account: "Müşteri",
    phone: "Telefon",
    subject: "Konu",
    dueOn: "Vade",
    note: "Not",
    empty: "Aranacak satır yok.",
    hint: "Aramada randevu verilirse listede işaretleyin.",
  },
  outputs: {
    merged: "{title} ve {count} belge daha",
  },
  store: {
    NOT_FOUND: "Belge şablonu bulunamadı.",
    KEY_TAKEN: "“{key}” anahtarlı bir belge şablonu zaten var.",
    INVALID_INPUT: "Şablonda düzeltilmesi gereken alanlar var.",
    NOT_PUBLISHED:
      "“{name}” şablonunun yayımlanmış sürümü yok; önce taslağı yayımlayın.",
    NO_CHANGES: "Taslakta yayımlanmamış bir değişiklik yok.",
    BUILTIN:
      "“{name}” şablonu programla gelir, silinemez; taslağını değiştirebilirsiniz.",
    REQUIRED_FIELD_REMOVED:
      "“{label}” alanı şablondan çıkarılamaz: kurumunuzun metni bu alana yazılır.",
    OUTPUT_UNKNOWN: "Bu belge çıktısı tanımlı değil.",
    LAYOUT_UNKNOWN: "Bu belge bu düzende basılmaz.",
    MERGE_MIXED:
      "Tek dosyada yalnız aynı belge çıktısının aynı düzeni birleştirilir.",
    EXCEL_UNKNOWN: "Bu belgenin Excel dosyası yok.",
    CHOICES_INVALID:
      "Belge seçenekleri kaydedilmedi: not en çok {length} karakter olabilir.",
    fields: {
      key: "Anahtar küçük harf, rakam, nokta, “_” ya da “-” içerir ve en çok 80 karakterdir.",
      name: "Şablonun adı boş olamaz (en çok 120 karakter).",
      kind: "Tür küçük harfle başlar; harf, rakam ve “_” içerir (en çok 40 karakter).",
      source: "Şablon metin olmalıdır.",
      css: "Stil metin olmalıdır.",
      layout: "Kâğıt, uzunluk ya da kenar boşlukları kullanılamıyor.",
      required:
        "Zorunlu alanlar bir alan adı ya da { field, label } listesidir.",
      values:
        "Zorunlu alanların metni alan adına göre yazılır; her biri en çok 50.000 karakterdir.",
      note: "Yayın notu en çok 500 karakterdir.",
      form: "Basılı formun düzeni kullanılamıyor: ölçüleri ve öğeleri geçerli olmalı; formun metni, stili ve kâğıdı verilmez (kâğıt formun ölçüsüdür).",
    },
  },
};

export type { DocTemplateTexts };
export { DOC_TEMPLATE_TEXTS };
