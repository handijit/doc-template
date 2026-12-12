import { describe, expect, test } from "vitest";

import {
  checkPublicationNote,
  checkTemplateDefinition,
  checkTemplateDraft,
  DOC_TEMPLATE_TEXTS,
  DocTemplateStoreError,
  renderStoredTemplate,
  renderStoredTemplatePages,
  sameTemplateContent,
  TemplateError,
} from "../../lib/index";
import type { TemplateContent } from "../../lib/index";

/** A stand-in for the theme stylesheet `readDocumentCss()` reads. */
const CSS = ".hd-doc{}";

const texts = DOC_TEMPLATE_TEXTS;

// The fields at fault as a record by field (the error's `fields` is data's `FieldIssue` list),
// the error itself still the prototype: its class, code, reason and message read through.
/** A refusal with its fields as a record by field. */
type Refused = Omit<DocTemplateStoreError, "fields"> & {
  fields: Readonly<Record<string, string>>;
};

const withFieldRecord = <E>(error: E): E =>
  error instanceof DocTemplateStoreError
    ? (Object.assign(Object.create(error) as object, {
        fields: Object.fromEntries(
          error.fields.map(({ field, message }) => [field, message])
        ),
      }) as E)
    : error;

const refusal = (work: () => unknown): Refused => {
  try {
    work();
  } catch (error) {
    return withFieldRecord(error as Refused);
  }
  throw new Error("nothing was refused");
};

const CONTENT: TemplateContent = {
  source: "<p>{{kurum_metni}}</p><p>{{ad}}</p>",
  css: ".x{color:#000}",
  layout: { paper: "A5", lengthMm: null, margin: null },
  required: [{ field: "kurum_metni", label: "Kurumunuzun metni" }],
};

describe("a template definition", () => {
  test("checked into its key, name, kind and content, the paper A4 unless given", () => {
    expect(
      checkTemplateDefinition(texts, {
        key: "enrollment.contract",
        name: "  Kayıt sözleşmesi ",
        kind: "contract",
        source: "<p>{{ad}}</p>",
      })
    ).toEqual({
      key: "enrollment.contract",
      name: "Kayıt sözleşmesi",
      kind: "contract",
      content: {
        source: "<p>{{ad}}</p>",
        css: "",
        layout: { paper: "A4", lengthMm: null, margin: null },
        required: [],
      },
    });
  });

  test("a roll's length, margins, CSS and required fields are kept as given", () => {
    expect(
      checkTemplateDefinition(texts, {
        key: "collection.receipt-80",
        name: "Makbuz (80 mm)",
        kind: "receipt",
        source: "x",
        css: "p{}",
        paper: "receipt-80",
        lengthMm: 140,
        margin: { top: 2 },
        required: ["a", { field: "b", label: "B alanı" }],
      }).content
    ).toEqual({
      source: "x",
      css: "p{}",
      layout: { paper: "receipt-80", lengthMm: 140, margin: { top: 2 } },
      required: [
        { field: "a", label: "a" },
        { field: "b", label: "B alanı" },
      ],
    });
  });

  test("every problem at once, each field's Turkish sentence", () => {
    const error = refusal(() =>
      checkTemplateDefinition(texts, {
        key: "Büyük Harf",
        name: " ",
        kind: "1x",
        source: 3,
        css: null,
        paper: "A3",
        required: "a",
      } as never)
    );
    expect(error).toBeInstanceOf(DocTemplateStoreError);
    expect(error.code).toBe("INVALID");
    expect(error.reason).toBe("INVALID_INPUT");
    expect(error.details).toEqual({ reason: "INVALID_INPUT" });
    expect(error.message).toBe("Şablonda düzeltilmesi gereken alanlar var.");
    expect(Object.keys(error.fields).sort()).toEqual(
      ["css", "key", "kind", "layout", "name", "required", "source"].sort()
    );
    expect(error.fields.layout).toBe(texts.store.fields.layout);
  });

  test("a definition that is not an object is refused field by field", () => {
    expect(
      Object.keys(
        refusal(() => checkTemplateDefinition(texts, [] as never)).fields
      )
    ).toEqual(["key", "kind", "name", "source"]);
    expect(
      refusal(() =>
        checkTemplateDefinition(texts, {
          key: "a",
          kind: "a",
          name: "x".repeat(121),
          source: "",
        })
      ).fields
    ).toEqual({ name: texts.store.fields.name });
  });

  test("a paper the theme lacks, margins that leave no room, or a length on a sheet, are a layout the store refuses", () => {
    for (const layout of [
      { paper: "A3" },
      { paper: "A5", margin: 80 },
      { paper: "A4", lengthMm: 100 },
      { paper: { widthMm: 0, heightMm: 10 } },
    ])
      expect(
        refusal(() =>
          checkTemplateDefinition(texts, {
            key: "a",
            kind: "a",
            name: "a",
            source: "",
            ...layout,
          } as never)
        ).fields
      ).toEqual({ layout: texts.store.fields.layout });
  });
});

describe("a draft's change", () => {
  const current = { name: "Onay formu", content: CONTENT };

  test("the fields given replace the draft's own; the rest stay", () => {
    expect(
      checkTemplateDraft(texts, current, { source: "<p>{{kurum_metni}}</p>" })
    ).toEqual({
      name: "Onay formu",
      content: { ...CONTENT, source: "<p>{{kurum_metni}}</p>" },
    });
    expect(
      checkTemplateDraft(texts, current, {
        name: "Açık rıza",
        paper: "A4",
        margin: 20,
        required: null,
      } as never)
    ).toEqual({
      name: "Açık rıza",
      content: {
        ...CONTENT,
        layout: { paper: "A4", lengthMm: null, margin: 20 },
        required: [],
      },
    });
  });

  test("a change that is not an object changes nothing; a bad field is refused", () => {
    expect(checkTemplateDraft(texts, current, null)).toEqual(current);
    expect(
      refusal(() => checkTemplateDraft(texts, current, { name: "" })).fields
    ).toEqual({ name: texts.store.fields.name });
    expect(
      refusal(() => checkTemplateDraft(texts, current, { lengthMm: 90 })).fields
    ).toEqual({ layout: texts.store.fields.layout });
  });
});

describe("a publication note", () => {
  test("trimmed, null when empty", () => {
    expect(checkPublicationNote(texts, "  Yeni madde ")).toBe("Yeni madde");
    expect(checkPublicationNote(texts, "  ")).toBeNull();
    expect(checkPublicationNote(texts, undefined)).toBeNull();
    expect(checkPublicationNote(texts, null)).toBeNull();
  });

  test("past 500 characters, or not a text, it is refused", () => {
    for (const note of ["x".repeat(501), 5])
      expect(refusal(() => checkPublicationNote(texts, note)).fields).toEqual({
        note: texts.store.fields.note,
      });
  });
});

describe("a stored template, printed", () => {
  test("two contents print the same when every part is the same", () => {
    expect(sameTemplateContent(CONTENT, { ...CONTENT })).toBe(true);
    expect(sameTemplateContent(CONTENT, { ...CONTENT, css: "" })).toBe(false);
  });

  test("its paper, CSS and required fields with the caller's data and options", () => {
    const document = renderStoredTemplate(
      { content: CONTENT },
      { kurum_metni: "Metin", ad: "Ayşe" },
      { title: "Onay", stylesheet: CSS }
    );
    expect([document.widthMm, document.heightMm]).toEqual([148, 210]);
    expect(document.html).toContain(".x{color:#000}");
    expect(document.html).toContain("<p>Metin</p><p>Ayşe</p>");
    expect(() =>
      renderStoredTemplate(
        { content: CONTENT },
        { ad: "Ayşe" },
        { title: "x", stylesheet: CSS }
      )
    ).toThrow(TemplateError);
  });

  test("a roll's length, the caller's page options; the caller's required fields beside the template's", () => {
    const roll: TemplateContent = {
      source: "{{a}}",
      css: "",
      layout: { paper: "receipt-80", lengthMm: 120, margin: 2 },
      required: [],
    };
    const document = renderStoredTemplate(
      { content: roll },
      { a: "x" },
      {
        title: "Fiş",
        stylesheet: CSS,
      }
    );
    expect(document.heightMm).toBe(120);
    expect(document.html).toContain(
      "@page{size:80mm 120mm;margin:2mm 2mm 2mm 2mm;"
    );
    expect(
      renderStoredTemplate(
        { content: CONTENT },
        { kurum_metni: "M" },
        { title: "x", stylesheet: CSS, pageNumbers: true, runningHead: "R" }
      ).html
    ).toContain("Sayfa");
    expect(() =>
      renderStoredTemplate(
        { content: roll },
        {},
        { title: "x", stylesheet: CSS, required: ["a"] }
      )
    ).toThrow(/“a” boş/u);
  });

  test("once per record, each on a page of its own", () => {
    const pages = renderStoredTemplatePages(
      { content: CONTENT },
      [
        { kurum_metni: "M", ad: "A" },
        { kurum_metni: "M", ad: "B" },
      ],
      { title: "Toplu", stylesheet: CSS }
    );
    expect(pages.html.match(/hd-sheet"/gu)).toHaveLength(2);
  });
});
