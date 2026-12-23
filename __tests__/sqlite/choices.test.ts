import { describe, expect, test } from "vitest";

import type {
  DocTemplateStoreError,
  TemplateDefinition,
} from "../../lib/index";
import {
  createOutputs,
  DOCUMENT_CHOICE_CHANNELS,
  documentChoiceOps,
} from "../../lib/sqlite";
import type { OutputProvider } from "../../lib/sqlite";
import { refusal, setup } from "../support/store";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const template = (key: string): TemplateDefinition => ({
  key,
  name: key,
  kind: "document",
  source: `{{> letterhead}}<table class="hd-table"><tr><th class="hd-vat">KDV</th></tr></table><div class="hd-photos"></div><div class="hd-signs"></div>{{> footer}}`,
});

/** A program with an invoice (the law wants its VAT), a handover paper and a contract. */
const program = () => {
  const { data, store } = setup();
  const outputs = createOutputs({
    data,
    store,
    company: () => ({ name: "Örnek", phone: "0212 555 01 23", logo: PNG }),
    stylesheet: "",
  });
  const provider = (
    code: string,
    given: Partial<OutputProvider>
  ): OutputProvider => ({
    code,
    layouts: { A4: template(code) },
    data: (_record, company) => ({ company }),
    frozen: () => true,
    ...given,
  });
  outputs.register(provider("invoice", { choices: { photos: "on" } }));
  outputs.register(
    provider("handover", {
      choices: { signs: "on", vat: "on", photos: "on" },
      frozen: () => false,
    })
  );
  outputs.register(provider("contract", {}));
  outputs.register(
    provider("bare", {
      data: () => ({}),
      choices: { logo: "never", phone: "always", note: "never" },
      frozen: () => false,
    })
  );
  outputs.install();
  const print = (output: string, record = "r-1"): string =>
    outputs.render({ output, record }).html.split("<body")[1] as string;
  return { outputs, print };
};
const EVERYTHING = {
  logo: true,
  phone: true,
  signs: true,
  vat: true,
  photos: true,
  note: "",
};
const NOTHING = {
  logo: false,
  phone: false,
  signs: false,
  vat: false,
  photos: false,
};

describe("the company's document choices", () => {
  test("print everything until something is chosen", () => {
    const { outputs, print } = program();
    expect(outputs.choices.get()).toEqual(EVERYTHING);
    const page = print("handover");
    expect(page).toContain(PNG);
    expect(page).toContain("TELEFON 0212 555 01 23");
    expect(page).not.toMatch(/hd-without|hd-footnote/);
  });

  test("leave out what was switched off, and print the note above the footer", () => {
    const { outputs, print } = program();
    outputs.choices.save({
      ...NOTHING,
      note: "  Garanti 6 aydır.\nTeşekkürler ",
    });
    const page = print("handover");
    expect(page).toMatch(/hd-without-signs hd-without-vat hd-without-photos"/);
    expect(page).not.toContain(PNG);
    expect(page).not.toContain("0212 555 01 23");
    expect(page).toContain(
      '<p class="hd-footnote">Garanti 6 aydır.\nTeşekkürler</p><footer'
    );
  });

  test("never reach what a document does not offer", () => {
    const { outputs, print } = program();
    outputs.choices.save({ ...NOTHING, note: "Not" });
    const invoice = print("invoice");
    expect(invoice).toContain("hd-without-photos");
    expect(invoice).not.toMatch(/hd-without-(vat|signs)/);
    // A document that says nothing keeps its signatures, its VAT and its photos.
    expect(print("contract")).not.toContain("hd-without");
    expect(print("contract")).not.toContain(PNG);
    expect(print("bare")).not.toMatch(/hd-without|Not/);
  });

  test("a final document stays as it was issued, a later one follows", () => {
    const { outputs, print } = program();
    outputs.choices.save({ note: "Eski not", photos: false });
    const issued = print("invoice", "f-1");
    outputs.choices.save({ ...NOTHING, note: "Yeni not", photos: true });
    expect(print("invoice", "f-1")).toBe(issued);
    expect(issued).toContain(PNG);
    const later = print("invoice", "f-2");
    expect(later).toContain("Yeni not");
    expect(later).not.toContain(PNG);
    // Printed together, each keeps its own.
    const both = outputs.merge([
      { output: "invoice", record: "f-1" },
      { output: "invoice", record: "f-2" },
    ]).html;
    expect(both).toMatch(
      /<section class="hd-sheet hd-without-photos">.*Eski not.*<section class="hd-sheet">.*Yeni not/s
    );
  });

  test.each([
    ["no object", "x"],
    ["an unknown field", { font: true }],
    ["a switch that is not a yes or a no", { logo: "hayır" }],
    ["a note that is not a text", { note: 3 }],
    ["a note too long", { note: "a".repeat(401) }],
  ])("refuse %s", (_name, input) => {
    const { outputs } = program();
    expect(
      refusal<DocTemplateStoreError>(() => outputs.choices.save(input)).reason
    ).toBe("CHOICES_INVALID");
    expect(outputs.choices.get()).toEqual(EVERYTHING);
  });
});

describe("what a document says itself", () => {
  /** A service paper whose boxes are off until asked for, and whose phone the law wants. */
  const service = () => {
    const { data, store } = setup();
    const outputs = createOutputs({
      data,
      store,
      company: () => ({ name: "Örnek", phone: "0212 555 01 23", logo: PNG }),
      stylesheet: "",
    });
    const register = (code: string, choices: OutputProvider["choices"]) =>
      outputs.register({
        code,
        layouts: { A4: template(code) },
        data: (_record, company) => ({ company }),
        choices,
      });
    register("delivery", { signs: "off", phone: "always" });
    register("statement", {});
    outputs.install();
    return {
      outputs,
      print: (output: string): string =>
        outputs.render({ output, record: "r-1" }).html,
    };
  };

  test("off until the company switches it on; a save of the rest leaves it so", () => {
    const { outputs, print } = service();
    expect(outputs.choices.get().signs).toBe(false);
    expect(print("delivery")).toContain("hd-without-signs");
    outputs.choices.save({ ...outputs.choices.get(), logo: false });
    expect(outputs.choices.get()).toMatchObject({ signs: false, logo: false });
    expect(outputs.choices.save({ signs: true }).signs).toBe(true);
    expect(print("delivery")).not.toContain("hd-without-signs");
    // Switched back, it is the company's own choice.
    expect(outputs.choices.save({ signs: false }).signs).toBe(false);
  });

  test("what it always prints stays, whatever the company chose for the others", () => {
    const { outputs, print } = service();
    outputs.choices.save({ phone: false });
    expect(print("delivery")).toContain("0212 555 01 23");
    expect(print("statement")).not.toContain("0212 555 01 23");
  });
});

describe("a program whose papers print less", () => {
  test("offers only what one of its templates has", () => {
    const { data, store } = setup();
    const outputs = createOutputs({
      data,
      store,
      company: () => ({ name: "Örnek" }),
      stylesheet: "",
    });
    const everything = { signs: "on", vat: "on", photos: "on" } as const;
    const plain = '{{> letterhead}}<div class="hd-signs"></div>{{> footer}}';
    outputs.register({
      code: "plan",
      layouts: { A4: { ...template("plan"), source: plain } },
      data: (_record, company) => ({ company }),
      choices: everything,
    });
    expect(outputs.choices.offered()).toEqual([
      "logo",
      "phone",
      "signs",
      "note",
    ]);
    expect(outputs.choices.get()).toMatchObject({ vat: false, photos: false });
    // Any layout of any document is enough.
    outputs.register({
      code: "album",
      layouts: {
        A4: { ...template("album"), source: plain },
        A5: {
          ...template("album-a5"),
          source: '<div class="hd-photos"></div>',
        },
      },
      data: () => ({}),
      choices: everything,
    });
    expect(outputs.choices.offered()).toContain("photos");
    expect(outputs.choices.offered()).not.toContain("vat");
  });
});

describe("the operations of Ayarlar", () => {
  test("read and save, with what the program's documents offer", () => {
    const { outputs } = program();
    const ops = documentChoiceOps(outputs);
    expect(ops.get()).toEqual({
      choices: EVERYTHING,
      offered: ["logo", "phone", "signs", "vat", "photos", "note"],
    });
    expect(ops.save({ vat: false })).toMatchObject({
      choices: { vat: false, logo: true },
    });
    expect(DOCUMENT_CHOICE_CHANNELS).toEqual({
      get: "core.document.choices",
      save: "core.document.choices.save",
    });
  });
});
