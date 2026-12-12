import {
  promissoryNoteFields,
  promissoryNoteTemplate,
  stockLabelTemplate,
} from "@handijitcom/print";
import { describe, expect, test } from "vitest";

import {
  checkTemplateDefinition,
  checkTemplateDraft,
  DOC_TEMPLATE_TEXTS,
  DocTemplateStoreError,
  formTemplateFields,
  promissoryNoteFormTemplate,
  renderStoredForm,
  renderStoredTemplate,
  renderStoredTemplatePages,
  sameTemplateContent,
  stockLabelFormTemplate,
  TemplateError,
} from "../../lib/index";
import type {
  FormItem,
  FormLayout,
  TemplateContent,
  TemplateDefinition,
} from "../../lib/index";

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

const refusal = <E = Refused>(work: () => unknown): E => {
  try {
    work();
  } catch (error) {
    return withFieldRecord(error as E);
  }
  throw new Error("nothing was refused");
};

const PNG = "data:image/png;base64,iVBORw0KGgo=";

/** A cheque leaf's skeleton with one item of every kind. */
const LEAF: FormLayout = {
  widthMm: 160,
  heightMm: 75,
  items: [
    {
      id: "payee",
      type: "text",
      x: 20,
      y: 30,
      width: 100,
      height: 6,
      text: "{payee}",
      fontSize: 10,
      bold: false,
      align: "left",
      maxLines: 1,
    },
    {
      id: "amount",
      type: "text",
      x: 120,
      y: 10,
      width: 35,
      height: 6,
      text: "#{amount}#",
      fontSize: 11,
      bold: true,
      align: "right",
      maxLines: 1,
    },
    {
      id: "serial",
      type: "barcode",
      x: 5,
      y: 60,
      width: 50,
      height: 10,
      symbology: "code128",
      value: "{serial}",
      showText: false,
    },
    {
      id: "check",
      type: "qr",
      x: 140,
      y: 55,
      width: 15,
      height: 15,
      value: "{serial}",
      ecc: "M",
    },
    {
      id: "gs1",
      type: "datamatrix",
      x: 120,
      y: 55,
      width: 15,
      height: 15,
      value: "{serial}",
      gs1: false,
    },
    {
      id: "rule",
      type: "line",
      x: 20,
      y: 37,
      width: 100,
      height: 1,
      orientation: "horizontal",
      thickness: 0.2,
    },
    {
      id: "frame",
      type: "box",
      x: 118,
      y: 8,
      width: 39,
      height: 10,
      thickness: 0.3,
      filled: false,
    },
    {
      id: "logo",
      type: "image",
      x: 5,
      y: 5,
      width: 10,
      height: 10,
      src: PNG,
      bitmap: null,
    },
  ],
};

const CHEQUE: TemplateDefinition = {
  key: "form.cheque.akbank",
  name: "Çek yaprağı",
  kind: "cheque",
  source: "",
  form: LEAF,
};

const formContent = (
  overrides: Partial<TemplateContent> = {}
): TemplateContent => ({
  ...checkTemplateDefinition(texts, CHEQUE).content,
  values: {},
  ...overrides,
});

/** The form with one item changed. */
const withItem = (index: number, change: Record<string, unknown>): unknown => ({
  ...LEAF,
  items: LEAF.items.map((item, at) =>
    at === index ? { ...item, ...change } : item
  ),
});

const formRefused = (form: unknown): boolean =>
  refusal(() => checkTemplateDefinition(texts, { ...CHEQUE, form })).fields
    .form === texts.store.fields.form;

describe("a pre-printed form's definition", () => {
  test("checked into a form template: no text, no CSS, the paper the form's size", () => {
    expect(checkTemplateDefinition(texts, CHEQUE)).toEqual({
      key: "form.cheque.akbank",
      name: "Çek yaprağı",
      kind: "cheque",
      content: {
        source: "",
        css: "",
        layout: {
          paper: { widthMm: 160, heightMm: 75 },
          lengthMm: null,
          margin: null,
          form: LEAF,
        },
        required: [],
      },
    });
  });

  test("the stored form is a copy with the known keys only", () => {
    const form = {
      ...LEAF,
      note: "x",
      items: [{ ...LEAF.items[0], colour: "red" }],
    };
    const { layout } = checkTemplateDefinition(texts, {
      ...CHEQUE,
      form,
    }).content;
    expect(layout.form).toEqual({ ...LEAF, items: [LEAF.items[0]] });
    expect(layout.form?.items[0]).not.toBe(form.items[0]);
    // A source left out, or null values for the paper, are the same as none.
    const bare = Object.fromEntries(
      Object.entries(CHEQUE).filter(([key]) => key !== "source")
    );
    expect(
      checkTemplateDefinition(texts, {
        ...bare,
        paper: null,
        lengthMm: null,
      }).content.layout.form
    ).toEqual(LEAF);
  });

  test("an image with its thermal bitmap is kept", () => {
    const bitmap = { width: 8, height: 1, data: "/w==" };
    expect(
      checkTemplateDefinition(texts, {
        ...CHEQUE,
        form: withItem(7, { bitmap }),
      }).content.layout.form?.items[7]
    ).toMatchObject({ bitmap });
  });

  test("a layout print cannot lay out is refused with every other problem", () => {
    expect(
      refusal(() =>
        checkTemplateDefinition(texts, { ...CHEQUE, key: "A", form: "x" })
      ).fields
    ).toEqual({
      key: texts.store.fields.key,
      form: texts.store.fields.form,
    });
    for (const form of [
      [],
      7,
      { ...LEAF, widthMm: 0 },
      { ...LEAF, widthMm: Number.NaN },
      { ...LEAF, heightMm: 1001 },
      { ...LEAF, heightMm: "75" },
      { ...LEAF, items: {} },
      { ...LEAF, items: Array.from({ length: 501 }, () => LEAF.items[6]) },
      { ...LEAF, items: [LEAF.items[0], LEAF.items[0]] },
      { ...LEAF, items: ["text"] },
      { ...LEAF, items: [[]] },
    ])
      expect(formRefused(form), JSON.stringify(form)).toBe(true);
  });

  test("an item of no kind print has, or with a value it cannot take, is refused", () => {
    const changes: [number, Record<string, unknown>][] = [
      [0, { type: 7 }],
      [0, { type: "constructor" }],
      [0, { type: "circle" }],
      [0, { id: "" }],
      [0, { id: "a b" }],
      [0, { id: 7 }],
      [0, { x: Number.POSITIVE_INFINITY }],
      [0, { y: "1" }],
      [0, { width: -1 }],
      [0, { height: undefined }],
      [0, { text: 7 }],
      [0, { text: "x".repeat(2001) }],
      [0, { fontSize: 0 }],
      [0, { bold: "yes" }],
      [0, { align: "justify" }],
      [0, { align: 1 }],
      [0, { maxLines: 0 }],
      [0, { maxLines: 1.5 }],
      [2, { symbology: "upc" }],
      [2, { showText: 1 }],
      [3, { ecc: "X" }],
      [4, { gs1: null }],
      [5, { orientation: "diagonal" }],
      [5, { thickness: -0.1 }],
      [6, { filled: "no" }],
      [7, { src: "https://example.com/logo.png" }],
      [7, { src: 7 }],
      [7, { src: `data:image/png;base64,${"A".repeat(1_000_000)}` }],
      [7, { bitmap: [] }],
      [7, { bitmap: "x" }],
      [7, { bitmap: { width: 0, height: 1, data: "" } }],
      [7, { bitmap: { width: 1, height: 0, data: "" } }],
      [7, { bitmap: { width: 1, height: 1, data: 7 } }],
      [7, { bitmap: { width: 1, height: 1, data: "A".repeat(1_000_001) } }],
    ];
    for (const [index, change] of changes)
      expect(formRefused(withItem(index, change)), JSON.stringify(change)).toBe(
        true
      );
  });

  test("a form brings no text, CSS or paper of its own", () => {
    for (const stray of [
      { source: "<p>{{x}}</p>" },
      { css: "p{}" },
      { paper: "A5" },
      { lengthMm: 100 },
      { margin: 0 },
    ])
      expect(
        refusal(() => checkTemplateDefinition(texts, { ...CHEQUE, ...stray }))
          .fields
      ).toEqual({ form: texts.store.fields.form });
    // An empty CSS is no CSS.
    expect(
      checkTemplateDefinition(texts, { ...CHEQUE, css: "" }).content.css
    ).toBe("");
  });
});

describe("a form template's draft", () => {
  const current = { name: "Çek yaprağı", content: formContent() };

  test("takes a new layout, its paper following the form", () => {
    const form = { ...LEAF, widthMm: 170 };
    const { content } = checkTemplateDraft(texts, current, { form });
    expect(content.layout).toEqual({
      paper: { widthMm: 170, heightMm: 75 },
      lengthMm: null,
      margin: null,
      form,
    });
    expect(sameTemplateContent(content, current.content)).toBe(false);
  });

  test("keeps its layout when the patch has none, the required fields and values as for any template", () => {
    const { name, content } = checkTemplateDraft(texts, current, {
      name: "Çek yaprağı (Akbank)",
      form: null,
      required: [{ field: "payee", label: "Lehtar" }],
      values: { payee: "Han Dijit" },
    });
    expect(name).toBe("Çek yaprağı (Akbank)");
    expect(content.layout.form).toEqual(LEAF);
    expect(content.required).toEqual([{ field: "payee", label: "Lehtar" }]);
    expect(content.values).toEqual({ payee: "Han Dijit" });
  });

  test("refuses a text, a paper or a broken layout", () => {
    expect(
      refusal(() => checkTemplateDraft(texts, current, { source: "<p></p>" }))
        .fields
    ).toEqual({ form: texts.store.fields.form });
    expect(
      refusal(() =>
        checkTemplateDraft(texts, current, { form: { ...LEAF, items: 1 } })
      ).fields
    ).toEqual({ form: texts.store.fields.form });
  });

  test("an HTML template does not become a form", () => {
    const html = {
      name: "Mektup",
      content: {
        source: "<p>{{x}}</p>",
        css: "",
        layout: { paper: "A4" as const, lengthMm: null, margin: null },
        required: [],
        values: {},
      },
    };
    expect(
      refusal(() => checkTemplateDraft(texts, html, { form: LEAF })).fields
    ).toEqual({ form: texts.store.fields.form });
  });
});

describe("renderStoredForm", () => {
  test("fills the form on a page of its size, the institution's values under the data", () => {
    const stored = {
      content: formContent({
        required: [{ field: "payee", label: "Lehtar" }],
        values: { payee: "Han Dijit", serial: "A-1" },
      }),
    };
    const page = renderStoredForm(
      stored,
      {
        amount: "1.250,00",
        serial: "B-7",
      },
      { stylesheet: CSS }
    );
    expect([page.widthMm, page.heightMm]).toEqual([160, 75]);
    expect(page.html).toContain("Han Dijit");
    expect(page.html).toContain("#1.250,00#");
    // print 1.0 warns that an image without a bitmap cannot go to a label printer's language.
    expect(page.warnings).toEqual([
      { itemId: "logo", code: "IMAGE_NOT_PRINTABLE", detail: "" },
    ]);
  });

  test("moves the layout by the printer's calibration and lays it on a larger sheet", () => {
    const stored = { content: formContent() };
    const data = { payee: "Ayşe", amount: "1", serial: "A-1" };
    const plain = renderStoredForm(stored, data, { stylesheet: CSS });
    const shifted = renderStoredForm(stored, data, {
      stylesheet: CSS,
      offsets: { xMm: 1.5, yMm: -0.5, items: { amount: { xMm: 1, yMm: 0 } } },
      dpi: 203,
    });
    expect(shifted.html).not.toBe(plain.html);
    const onA4 = renderStoredForm(stored, data, {
      stylesheet: CSS,
      sheet: { widthMm: 210, heightMm: 297, xMm: 25, yMm: 0 },
    });
    expect([onA4.widthMm, onA4.heightMm]).toEqual([210, 297]);
    expect(() =>
      renderStoredForm(stored, data, {
        stylesheet: CSS,
        sheet: { widthMm: 100, heightMm: 100, xMm: 0, yMm: 0 },
      })
    ).toThrow(RangeError);
    expect(() =>
      renderStoredForm(stored, data, {
        stylesheet: CSS,
        offsets: { xMm: 90, yMm: 0 },
      })
    ).toThrow(RangeError);
  });

  test("a required field that is empty stops it with required-empty, the program's words first", () => {
    const stored = {
      content: formContent({ required: [{ field: "payee", label: "Lehtar" }] }),
    };
    const error = refusal<TemplateError>(() =>
      renderStoredForm(stored, { payee: "  " }, { stylesheet: CSS })
    );
    expect(error).toBeInstanceOf(TemplateError);
    expect(error).toMatchObject({
      code: "required-empty",
      subject: "payee",
      line: 1,
      column: 1,
      offset: 0,
      partial: null,
      message:
        "“Lehtar” boş. Bu alana kurumunuzun metnini yazmadan belge basılamaz.",
    });
    expect(
      refusal(() =>
        renderStoredForm(
          { content: formContent() },
          { payee: "Ayşe" },
          {
            stylesheet: CSS,
            required: ["amount"],
            texts: { errors: { "required-empty": "{subject}: boş" } },
          }
        )
      ).message
    ).toBe("amount: boş");
    expect(() => renderStoredForm(stored, {}, { stylesheet: CSS })).toThrow(
      TemplateError
    );
  });

  test("a form prints only through renderStoredForm, an HTML template never through it", () => {
    const stored = { content: formContent() };
    expect(() =>
      renderStoredTemplate(stored, {}, { title: "Çek", stylesheet: CSS })
    ).toThrow(TypeError);
    expect(() =>
      renderStoredTemplatePages(stored, [{}], { title: "Çek", stylesheet: CSS })
    ).toThrow(TypeError);
    expect(() =>
      renderStoredForm(
        {
          content: {
            source: "<p></p>",
            css: "",
            layout: { paper: "A4", lengthMm: null, margin: null },
            required: [],
          },
        },
        {},
        { stylesheet: CSS }
      )
    ).toThrow(TypeError);
  });

  test("formTemplateFields lists every field the form binds, each once", () => {
    expect(formTemplateFields(LEAF)).toEqual(["payee", "amount", "serial"]);
  });
});

describe("the starter templates", () => {
  test("promissoryNoteFormTemplate: print's note on A5 landscape, filled by promissoryNoteFields", () => {
    const definition = promissoryNoteFormTemplate();
    expect(definition).toEqual({
      key: "form.promissory-note",
      name: "Bono (A5 yatay)",
      kind: "promissory_note",
      source: "",
      form: promissoryNoteTemplate(),
    });
    expect(
      promissoryNoteFormTemplate({ key: "note.own", name: "Senet" })
    ).toMatchObject({ key: "note.own", name: "Senet" });
    const { content } = checkTemplateDefinition(texts, definition);
    expect(content.layout.paper).toEqual({ widthMm: 210, heightMm: 148 });
    const fields = promissoryNoteFields(
      {
        amount: 125_000,
        currency: "TRY",
        issueDate: "2026-11-14",
        issuePlace: "İstanbul",
        dueDate: "2026-12-14",
        paymentPlace: "İstanbul",
        payee: "Han Dijit",
        debtor: { name: "Ayşe Yılmaz", address: "Kadıköy", taxId: "" },
      },
      { amountToWords: () => "binikiyüzelli Türk lirası" }
    );
    const page = renderStoredForm(
      { content: { ...content, values: {} } },
      fields,
      { stylesheet: CSS }
    );
    expect(page.html).toContain("BONO");
    expect(page.html).toContain("Han Dijit");
  });

  test("stockLabelFormTemplate: a size on a stock, with the note or a second QR code", () => {
    expect(stockLabelFormTemplate("label-40x30", "paper")).toEqual({
      key: "label.40x30.paper",
      name: "Etiket 40 × 30 mm, Kâğıt (doğrudan termal)",
      kind: "label",
      source: "",
      form: stockLabelTemplate("label-40x30", "paper"),
    });
    expect(
      stockLabelFormTemplate("label-60x40", "outdoor", { secondQr: true })
    ).toEqual({
      key: "label.60x40.outdoor.link",
      name: "Etiket 60 × 40 mm, Dış ortam (polyester, ribbonlu), iki QR kod",
      kind: "label",
      source: "",
      form: stockLabelTemplate("label-60x40", "outdoor", { secondQr: true }),
    });
    expect(
      stockLabelFormTemplate("label-100x50", "waterproof", {
        key: "pieces.label",
        name: "Cihaz etiketi",
      })
    ).toMatchObject({ key: "pieces.label", name: "Cihaz etiketi" });
    expect(() =>
      stockLabelFormTemplate("label-10x10" as "label-40x30", "paper")
    ).toThrow(RangeError);
    for (const definition of [
      stockLabelFormTemplate("label-40x30", "paper"),
      stockLabelFormTemplate("label-100x50", "waterproof", { secondQr: true }),
    ])
      expect(
        checkTemplateDefinition(texts, definition).content.layout.form
      ).toEqual(definition.form);
  });

  test("every item kind of a form is one the check takes", () => {
    const kinds: FormItem["type"][] = LEAF.items.map((item) => item.type);
    expect(new Set(kinds)).toEqual(
      new Set(["text", "barcode", "qr", "datamatrix", "line", "box", "image"])
    );
  });
});
