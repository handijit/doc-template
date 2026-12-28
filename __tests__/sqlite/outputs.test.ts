import { DatabaseSync } from "node:sqlite";

import { createTableRegistry, defineTable } from "@handijitcom/data";
import {
  createStore,
  markSample,
  migrateDataTables,
  migrateModule,
  removeSampleData,
} from "@handijitcom/data/sqlite";
import type { DocumentCompany } from "@handijitcom/document-theme";
import { describe, expect, test, vi } from "vitest";

import type { DocTemplateStoreError } from "../../lib/index";
import type { TemplateDefinition } from "../../lib/index";
import {
  createDocTemplateStore,
  createOutputs,
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_VERSION,
  DOC_TEMPLATE_TABLES,
  migrateDocTemplateSchema,
  purgePrints,
} from "../../lib/sqlite";
import type {
  OutputProvider,
  OutputsOptions,
  PrintedOutput,
} from "../../lib/sqlite";
import { refusal, setup } from "../support/store";

const CSS = ".hd-doc{}";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const OTHER_PNG = "data:image/png;base64,iVBORw0KGgoAAAA=";

const SHEET: TemplateDefinition = {
  key: "invoice.a4",
  name: "Fatura",
  kind: "invoice",
  source:
    "{{> letterhead}}<p>{{party}}</p><p>{{facts.total | money}}</p>{{#if facts.stamp}}<b>{{facts.stamp}}</b>{{/if}}<i>{{facts.ettn}}</i>",
};
const ROLL: TemplateDefinition = {
  key: "invoice.80",
  name: "Fatura (80 mm)",
  kind: "invoice",
  paper: "receipt-80",
  source: "{{> letterhead}}<p>rulo {{party}}</p>",
};

/** A program with an `invoice` output over a record the tests change. */
const program = (
  options: Partial<OutputsOptions> = {},
  given: Partial<OutputProvider> = {}
) => {
  const { db, data, store } = setup();
  const state = {
    company: { name: "Örnek Oto Servis", logo: PNG } as DocumentCompany,
    party: "Can Er",
    total: 45000,
    stamp: null as string | null,
    ettn: null as string | null,
    final: true as boolean | string,
  };
  const company = vi.fn(() => state.company);
  const provider: OutputProvider = {
    code: "invoice",
    layouts: { A4: SHEET, "receipt-80": ROLL },
    data: (_record, head) => ({
      company: head,
      party: state.party,
      facts: { total: state.total, stamp: state.stamp, ettn: state.ettn },
    }),
    frozen: () => state.final,
    live: () => ({ facts: { stamp: state.stamp, ettn: state.ettn } }),
    ...given,
  };
  const outputs = createOutputs({
    data,
    store,
    company,
    stylesheet: CSS,
    ...options,
  });
  outputs.register(provider);
  outputs.install();
  const count = (table: string): number =>
    (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return { db, data, store, state, company, provider, outputs, count };
};

const invoice = (record = "f-1", layout?: string) => ({
  output: "invoice",
  record,
  layout,
});

describe("the outputs registry", () => {
  test("installs every layout's template once, under its own key", () => {
    const { outputs, store } = program();
    expect(outputs.install()).toEqual([]);
    expect(store.list().map((template) => template.key)).toEqual([
      "invoice.a4",
      "invoice.80",
    ]);
  });

  test("a later provider of the same code replaces the earlier; one without a layout is a mistake", () => {
    const { outputs, provider } = program();
    outputs.register({ ...provider, title: () => "Satış faturası" });
    expect(outputs.render(invoice()).title).toBe("Satış faturası");
    expect(() => {
      outputs.register({ ...provider, layouts: {} });
    }).toThrow(TypeError);
  });

  test("refuses an unknown output, layout and Excel file with the program's sentence", () => {
    const { outputs } = program({
      texts: { store: { OUTPUT_UNKNOWN: "Yok: {output}" } },
    });
    const unknown = refusal<DocTemplateStoreError>(() =>
      outputs.render({ output: "teklif", record: "1" })
    );
    expect(unknown).toMatchObject({
      code: "NOT_FOUND",
      reason: "OUTPUT_UNKNOWN",
      message: "Yok: teklif",
      fields: { output: "Yok: teklif" },
    });
    expect(refusal(() => outputs.render(invoice("f-1", "A5")))).toMatchObject({
      code: "INVALID",
      reason: "LAYOUT_UNKNOWN",
      details: { layout: "A5", layouts: ["A4", "receipt-80"] },
    });
    expect(
      refusal(() => outputs.render(invoice("f-1", "constructor")))
    ).toMatchObject({ reason: "LAYOUT_UNKNOWN" });
    expect(
      refusal(() => outputs.excel({ output: "invoice", record: "f-1" }))
    ).toMatchObject({ code: "INVALID", reason: "EXCEL_UNKNOWN" });
  });

  test("gives the Excel file with the output's choices", () => {
    const excel = vi.fn(() => ({ fileName: "dokum.xlsx", tables: [] }));
    const { outputs } = program({}, { excel });
    expect(outputs.excel({ output: "invoice", record: "a" })).toEqual({
      fileName: "dokum.xlsx",
      tables: [],
    });
    outputs.excel({ output: "invoice", record: "a", params: { from: "x" } });
    expect(excel.mock.calls).toEqual([
      ["a", {}],
      ["a", { from: "x" }],
    ]);
  });
});

describe("render", () => {
  test("prints the asked layout, the first by default, with the decorated data", () => {
    const { outputs, store } = program({
      decorate: (item, data) => ({
        ...data,
        party: `${item.output}/${item.record}/${item.layout}/${String(item.params.x)}`,
      }),
    });
    const sheet = outputs.render({ ...invoice(), params: { x: 1 } });
    expect(sheet).toMatchObject({
      paper: "A4",
      widthMm: 210,
      heightMm: 297,
      missing: [],
      revisionId: store.published("invoice.a4").id,
    });
    expect(sheet).not.toHaveProperty("title");
    expect(sheet.html).toContain("<title>Fatura</title>");
    expect(sheet.html).toContain("invoice/f-1/A4/1");
    expect(sheet.html).toContain(PNG);
    const slip = outputs.render(invoice("f-2", "receipt-80"));
    expect(slip).toMatchObject({ paper: "receipt-80", widthMm: 80 });
    expect(slip).not.toHaveProperty("heightMm");
  });

  test("a document drawn whole takes the template's place", () => {
    const { outputs, count } = program({
      whole: ({ params }) =>
        params?.kind === "part"
          ? { title: "Etiket", html: "<p>e</p>", widthMm: 60, heightMm: 40 }
          : null,
    });
    expect(outputs.render({ ...invoice(), params: { kind: "part" } })).toEqual({
      html: "<p>e</p>",
      title: "Etiket",
      paper: "label-60x40",
      widthMm: 60,
      heightMm: 40,
      missing: [],
      revisionId: null,
    });
    expect(count("doctemplate_print")).toBe(0);
    expect(outputs.render(invoice()).paper).toBe("A4");
  });
});

describe("a document that is not final", () => {
  test("is printed as the record stands and keeps nothing", () => {
    for (const given of [{}, { frozen: undefined, live: undefined }]) {
      const { outputs, state, count } = program({}, given as object);
      state.final = false;
      expect(outputs.render(invoice()).html).toContain("Can Er");
      state.party = "Ada Su";
      state.company = { name: "Yeni Unvan" };
      const again = outputs.render(invoice()).html;
      expect(again).toContain("Ada Su");
      expect(again).toContain("Yeni Unvan");
      expect(count("doctemplate_print")).toBe(0);
    }
  });
});

describe("a final document", () => {
  test("sentinel: a reprint is the first printout, whatever changed since", () => {
    const { outputs, state, provider, store, company } = program();
    const first = outputs.render(invoice());
    state.party = "Ada Su";
    state.total = 1;
    state.company = { name: "Yeni Unvan", logo: OTHER_PNG };
    // The program's next version brings a new text.
    outputs.register({
      ...provider,
      layouts: { A4: { ...SHEET, source: "<p>yeni</p>" }, "receipt-80": ROLL },
    });
    outputs.install();
    company.mockClear();
    expect(outputs.render(invoice())).toEqual(first);
    expect(company).not.toHaveBeenCalled();
    // A document first printed now takes the new text.
    const next = outputs.render(invoice("f-2"));
    expect(next.html).toContain("<p>yeni</p>");
    expect(next.revisionId).toBe(store.published("invoice.a4").id);
    expect(next.revisionId).not.toBe(first.revisionId);
  });

  test("sentinel: a preview keeps nothing; the document is kept as it stands when it is printed", () => {
    const { outputs, state, count } = program();
    const look = { keep: false };
    expect(outputs.render(invoice(), look).html).toContain("Can Er");
    expect(
      outputs.merge([invoice("f-1"), invoice("f-2")], look).html
    ).toContain("Can Er");
    expect(count("doctemplate_print")).toBe(0);
    state.party = "Ada Su";
    expect(outputs.render(invoice(), look).html).toContain("Ada Su");
    const printed = outputs.render(invoice());
    state.party = "Ece Ak";
    // Once printed, a look shows the printed one; the other is still as the record stands.
    expect(outputs.render(invoice(), look)).toEqual(printed);
    expect(outputs.render(invoice("f-2"), look).html).toContain("Ece Ak");
    expect(count("doctemplate_print")).toBe(1);
  });

  test("another layout prints the kept data with the revision of that day", () => {
    const { outputs, state, provider, store } = program();
    outputs.render(invoice());
    const roll = store.published("invoice.80").id;
    state.party = "Ada Su";
    outputs.register({
      ...provider,
      layouts: { A4: SHEET, "receipt-80": { ...ROLL, source: "<p>yeni</p>" } },
    });
    outputs.install();
    const printed = outputs.render(invoice("f-1", "receipt-80"));
    expect(printed.html).toContain("rulo Can Er");
    expect(printed.html).toContain(PNG);
    expect(printed.revisionId).toBe(roll);
  });

  test("a layout the program gained later takes its template's first revision for good", () => {
    const { outputs, provider, store } = program();
    outputs.render(invoice());
    const a5 = { ...ROLL, key: "invoice.a5", paper: "A5" as const };
    outputs.register({ ...provider, layouts: { A4: SHEET, A5: a5 } });
    outputs.install();
    const first = outputs.render(invoice("f-1", "A5"));
    expect(first.html).toContain("rulo Can Er");
    outputs.register({
      ...provider,
      layouts: { A4: SHEET, A5: { ...a5, source: "<p>yeni</p>" } },
    });
    outputs.install();
    expect(store.published("invoice.a5").revisionNo).toBe(2);
    expect(outputs.render(invoice("f-1", "A5"))).toEqual(first);
  });

  test("what is born later is laid over the kept data: the void stamp, the ETTN", () => {
    const { outputs, state } = program();
    const first = outputs.render(invoice()).html;
    expect(first).not.toContain("<b>");
    state.party = "Ada Su";
    state.stamp = "İPTAL EDİLDİ";
    state.ettn = "7f1c";
    const voided = outputs.render(invoice()).html;
    expect(voided).toContain("<b>İPTAL EDİLDİ</b>");
    expect(voided).toContain("<i>7f1c</i>");
    // The fields beside them are still the document's own.
    expect(voided).toContain("Can Er");
    expect(voided).toContain("450,00 TL");
    // Taken back, it is gone from the next printout too.
    state.stamp = null;
    state.ettn = null;
    expect(outputs.render(invoice()).html).toBe(first);
  });

  test("a record with several documents keeps each under its own name", () => {
    const { outputs, state } = program();
    state.final = "2026-12-01";
    const first = outputs.render(invoice());
    state.final = "2026-12-02";
    state.party = "Ada Su";
    expect(outputs.render(invoice()).html).toContain("Ada Su");
    state.final = "2026-12-01";
    expect(outputs.render(invoice())).toEqual(first);
  });

  test("the logo is kept once per image; a company without one, or no company, prints too", () => {
    const { outputs, state, count, db } = program();
    outputs.render(invoice("f-1"));
    outputs.render(invoice("f-2"));
    expect(count("doctemplate_logo")).toBe(1);
    state.company = { name: "Örnek Oto Servis", logo: OTHER_PNG };
    outputs.render(invoice("f-3"));
    expect(count("doctemplate_logo")).toBe(2);
    state.company = { name: "Örnek Oto Servis", logo: null };
    expect(outputs.render(invoice("f-4")).html).not.toContain("<img");
    expect(count("doctemplate_logo")).toBe(2);
    const stored = db.prepare("SELECT data FROM doctemplate_print").all() as {
      data: string;
    }[];
    expect(stored.some((row) => row.data.includes("base64"))).toBe(false);

    const bare = program({}, { data: () => ({ party: "Can Er", facts: {} }) });
    expect(bare.outputs.render(invoice()).missing).toContain("company.name");
    expect(bare.count("doctemplate_logo")).toBe(0);
  });

  test("a document that cannot be printed is not kept", () => {
    const { outputs, state, count } = program();
    state.total = 0.5;
    expect(refusal(() => outputs.render(invoice()))).toMatchObject({
      reason: "TEMPLATE",
    });
    expect(count("doctemplate_print")).toBe(0);
    expect(count("doctemplate_logo")).toBe(0);
    state.total = 100;
    expect(outputs.render(invoice()).html).toContain("1,00 TL");
  });
});

describe("the look of a kept document", () => {
  const LATER = ":root{--x:1}.hd-doc{color:red}";
  /** The program's next version over the same file: another theme. */
  const updated = (
    { data, store, provider }: ReturnType<typeof program>,
    stylesheet = LATER
  ) => {
    const outputs = createOutputs({
      data,
      store,
      company: () => ({ name: "Örnek Oto Servis" }),
      stylesheet,
    });
    outputs.register(provider);
    outputs.install();
    return outputs;
  };

  test("stays byte for byte after the theme changed, on every layout", () => {
    const first = program();
    const sheet = first.outputs.render(invoice());
    const roll = first.outputs.render(invoice("f-1", "receipt-80"));
    const later = updated(first);
    expect(later.render(invoice())).toEqual(sheet);
    expect(later.render(invoice(), { keep: false })).toEqual(sheet);
    expect(later.render(invoice("f-1", "receipt-80"))).toEqual(roll);
    // The page's own rule comes from the file too, not from today's theme.
    first.db.exec(
      "UPDATE doctemplate_look SET page_rules = replace(page_rules, '297mm', '296mm')"
    );
    expect(later.render(invoice()).html).toContain("210mm 296mm");
    // A new one has today's.
    expect(later.render(invoice("f-2")).html).toContain("color:red");
    expect(first.count("doctemplate_look")).toBe(2);
  });

  test("is kept once, however many documents have it", () => {
    const { outputs, count } = program();
    for (const record of ["f-1", "f-2", "f-3"]) outputs.render(invoice(record));
    expect(count("doctemplate_look")).toBe(1);
  });

  test("of a document kept before looks were is the first the file has", () => {
    const first = program();
    first.outputs.render(invoice());
    first.db.exec(
      "UPDATE doctemplate_print SET look_hash = NULL; DELETE FROM doctemplate_look"
    );
    // No look yet: today's, until the program starts again.
    expect(first.outputs.render(invoice()).html).toContain(CSS);
    const second = updated(first);
    expect(first.count("doctemplate_look")).toBe(1);
    const then = second.render(invoice());
    expect(then.html).toContain("color:red");
    const third = updated(first, ".hd-doc{color:blue}");
    third.render(invoice("f-2"));
    expect(third.render(invoice())).toEqual(then);
  });

  test("before looks were is the one the program's releases say, where they say it", () => {
    const first = program();
    first.outputs.render(invoice());
    first.db.exec(
      "UPDATE doctemplate_print SET look_hash = NULL; DELETE FROM doctemplate_look"
    );
    const { data, store, provider } = first;
    const outputs = createOutputs({
      data,
      store,
      company: () => ({ name: "Örnek Oto Servis" }),
      stylesheet: LATER,
      firstLook: (today) => ({ ...today, stylesheet: ".hd-doc{color:gray}" }),
    });
    outputs.register(provider);
    outputs.install();
    expect(outputs.render(invoice()).html).toContain("color:gray");
    // One printed today has today's.
    expect(outputs.render(invoice("f-2")).html).toContain("color:red");
  });

  test("names its fonts: each file is in the data file once, whole on the paper", () => {
    const face = (weight: number, file: string): string =>
      `@font-face{font-weight:${String(weight)};src:url("data:font/woff2;base64,${file}")}`;
    const fonts = face(400, "AAAA") + face(700, "BBBB");
    const first = program({ stylesheet: fonts });
    const printed = first.outputs.render(invoice());
    expect(printed.html).toContain(fonts);
    const later = updated(first, `${fonts}.hd-doc{color:red}`);
    later.render(invoice("f-2"));
    expect(first.count("doctemplate_look")).toBe(2);
    expect(first.count("doctemplate_font")).toBe(2);
    expect(later.render(invoice())).toEqual(printed);
  });

  test("of each is its own when several are printed together", () => {
    const first = program();
    const alone = first.outputs.merge([invoice("f-1"), invoice("f-2")]);
    const later = updated(first);
    expect(later.merge([invoice("f-1"), invoice("f-2")])).toEqual(alone);
    const { html } = later.merge([
      invoice("f-1"),
      invoice("f-3"),
      invoice("f-2"),
    ]);
    const [, inside] =
      /<template shadowrootmode="open">(.*?)<\/template>/s.exec(
        html
      ) as unknown as [string, string];
    expect(html.match(/shadowrootmode/g)).toHaveLength(1);
    expect(inside).toContain("<style>:host{--x:1}.hd-doc{color:red}");
    expect(inside).toContain('<div class="hd-doc hd-doc--a4');
    expect(html.replace(inside, "")).not.toContain("color:red");
  });
});

describe("merge", () => {
  test("prints each record on its page, the company read once", () => {
    const { outputs, company, store } = program(
      {},
      { data: (record, head) => ({ company: head, party: record, facts: {} }) }
    );
    const merged = outputs.merge([invoice("f-1"), invoice("f-2", "A4")]);
    expect(merged.html.match(/<section class="hd-sheet">/g)).toHaveLength(2);
    expect(merged.html).toContain("<p>f-2</p>");
    expect(merged.revisionId).toBe(store.published("invoice.a4").id);
    // `total` is lacking on both pages, listed once.
    expect(merged.missing).toEqual(["facts.total"]);
    expect(company).toHaveBeenCalledTimes(1);
  });

  test("each kept document keeps its own revision among the pages", () => {
    const { outputs, provider } = program({}, { title: () => "Faturalar" });
    outputs.render(invoice("f-1"));
    outputs.register({
      ...provider,
      layouts: {
        A4: { ...SHEET, source: "<p>yeni {{party}}</p>", css: ".x{}" },
      },
    });
    outputs.install();
    const merged: PrintedOutput = outputs.merge([
      invoice("f-1"),
      invoice("f-2"),
      invoice("f-3"),
    ]);
    expect(merged.title).toBe("Faturalar");
    expect(merged.revisionId).toBeNull();
    expect(merged.html).toContain("450,00 TL");
    expect(merged.html.match(/<p>yeni Can Er<\/p>/g)).toHaveLength(2);
    expect(merged.html.split(".x{}")).toHaveLength(2);
  });

  test("the title names the record from what is printed, and a merged file after its first", () => {
    const title = vi.fn(
      (record: string, params: object, printed: Record<string, unknown>) =>
        `Fatura ${record} · ${String(printed["party"])}${"ek" in params ? " (ek)" : ""}`
    );
    const { outputs, state } = program({}, { title });
    const first = outputs.render(invoice("f-1"));
    expect(first.title).toBe("Fatura f-1 · Can Er");
    expect(first.html).toContain("<title>Fatura f-1 · Can Er</title>");
    // The kept document still says who it was made out to.
    state.party = "Can Yılmaz";
    expect(outputs.render(invoice("f-1")).title).toBe("Fatura f-1 · Can Er");
    expect(
      outputs.render({ ...invoice("f-2"), params: { ek: true } }).title
    ).toBe("Fatura f-2 · Can Yılmaz (ek)");
    expect(
      outputs.merge([invoice("f-1"), invoice("f-2"), invoice("f-3")]).title
    ).toBe("Fatura f-1 · Can Er ve 2 belge daha");
    expect(outputs.merge([invoice("f-1"), invoice("f-1")]).title).toBe(
      "Fatura f-1 · Can Er"
    );
  });

  test("refuses different outputs or layouts in one file; no item is a mistake", () => {
    const { outputs, provider } = program();
    outputs.register({ ...provider, code: "copy" });
    for (const items of [
      [invoice(), { output: "copy", record: "f-1" }],
      [invoice(), invoice("f-2", "receipt-80")],
    ])
      expect(refusal(() => outputs.merge(items))).toMatchObject({
        code: "INVALID",
        reason: "MERGE_MIXED",
      });
    expect(() => outputs.merge([])).toThrow(TypeError);
  });
});

test("a kept document keeps the accounts it was issued with", () => {
  const PAID = { ...SHEET, source: "{{> letterhead}}{{> payment}}" };
  const account = { bank: "Ziraat", iban: "TR330006100519786457841326" };
  const { outputs, state } = program({}, { layouts: { A4: PAID } });
  const head = state.company;
  expect(outputs.render(invoice("f-1")).html).not.toContain("ÖDEME İÇİN");
  state.company = { ...head, bankAccounts: [account] } as DocumentCompany;
  expect(outputs.render(invoice("f-1")).html).not.toContain("ÖDEME İÇİN");
  expect(outputs.render(invoice("f-2")).html).toContain("Ziraat");
  state.company = head;
  expect(outputs.render(invoice("f-2")).html).toContain("Ziraat");
});

describe("a file's name", () => {
  const name = (
    record: string,
    params: Readonly<Record<string, unknown>>,
    printed: Readonly<Record<string, unknown>>
  ) => ({
    of: String(printed["party"]),
    document: "Fatura",
    detail: (params["days"] as string | undefined) ?? record,
  });

  test("is told in parts from what is printed, for the PDF and the Excel file alike", () => {
    const { outputs, state, count } = program(
      {},
      { fileName: name, excel: () => ({ tables: [] }) }
    );
    const first = { of: "Can Er", document: "Fatura", detail: "f-1" };
    // A look at the Excel file keeps no printout.
    const before = count("doctemplate_print");
    expect(outputs.excel({ output: "invoice", record: "f-1" })).toEqual({
      fileName: first,
      tables: [],
    });
    expect(count("doctemplate_print")).toBe(before);
    expect(outputs.render(invoice()).fileName).toEqual(first);
    // The kept document still says who it was made out to, in either file.
    state.party = "Can Yılmaz";
    expect(outputs.render(invoice()).fileName).toEqual(first);
    expect(
      outputs.excel({ output: "invoice", record: "f-1" }).fileName
    ).toEqual(first);
  });

  test("an Excel file's own name goes first; without any it has the document's", () => {
    const own = program(
      {},
      {
        fileName: name,
        excel: () => ({ fileName: { document: "Döküm" }, tables: [] }),
      }
    );
    expect(
      own.outputs.excel({ output: "invoice", record: "a" }).fileName
    ).toEqual({ document: "Döküm" });
    const none = program({}, { excel: () => ({ tables: [] }) });
    expect(
      none.outputs.excel({ output: "invoice", record: "a" }).fileName
    ).toEqual({ document: "Fatura" });
    expect(none.outputs.render(invoice())).not.toHaveProperty("fileName");
  });

  test("of several records says no name: the detail they share, else the day", () => {
    const { outputs } = program({}, { fileName: name });
    const days = { params: { days: "2026-12" } };
    expect(outputs.merge([invoice("f-1"), invoice("f-1")]).fileName).toEqual({
      of: "Can Er",
      document: "Fatura",
      detail: "f-1",
    });
    expect(outputs.merge([invoice("f-1"), invoice("f-2")]).fileName).toEqual({
      document: "Fatura",
      detail: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
    });
    const people = program(
      {},
      {
        fileName: (record, params) => ({
          ...name(record, params, {}),
          of: record,
        }),
      }
    ).outputs;
    expect(
      people.merge([
        { ...invoice("f-1"), ...days },
        { ...invoice("f-2"), ...days },
      ]).fileName
    ).toEqual({ document: "Fatura", detail: "2026-12" });
    const plain = program(
      {},
      { fileName: (record) => ({ of: record, document: "Etiket" }) }
    ).outputs;
    expect(
      plain.merge([invoice("f-1"), invoice("f-2")]).fileName?.detail
    ).toMatch(/^\d{4}-/);
  });

  test("of a document drawn whole is its own", () => {
    const drawn = { title: "Etiket", html: "", widthMm: 60, heightMm: 40 };
    const fileName = { of: "Yağ filtresi", document: "Etiket" };
    const whole = vi
      .fn()
      .mockReturnValueOnce({ ...drawn, fileName })
      .mockReturnValue(drawn);
    const { outputs } = program({ whole });
    expect(outputs.render(invoice()).fileName).toEqual(fileName);
    expect(outputs.render(invoice())).not.toHaveProperty("fileName");
  });
});

describe("a kept document's end", () => {
  test("a disposal destroys it with its values in the journal; the chain stays whole", () => {
    const { outputs, state, data, db, count } = program();
    outputs.render(invoice("f-1"));
    outputs.render(invoice("f-2"));
    expect(purgePrints(data, ["f-1", "f-1", "yok"], { reason: "KVKK" })).toBe(
      1
    );
    expect(count("doctemplate_print")).toBe(1);
    const journal = db
      .prepare(
        "SELECT op, changes, reason FROM data_journal WHERE table_name = 'doctemplate_print' ORDER BY seq"
      )
      .all() as { op: string; changes: string; reason: string | null }[];
    expect(journal.map((entry) => entry.op)).toEqual([
      "insert",
      "insert",
      "purge",
    ]);
    expect(journal[0]?.changes).not.toContain("Can Er");
    expect(journal[2]?.reason).toBe("KVKK");
    expect(data.journal.verify().ok).toBe(true);
    // The anonymised record is kept again as it stands.
    state.party = "Silinmiş kişi";
    expect(outputs.render(invoice("f-1")).html).toContain("Silinmiş kişi");
    expect(purgePrints(data, ["f-2"])).toBe(1);
  });

  test("a sample record's document goes with the sample data, a real one's stays", () => {
    const { outputs, data, db, count } = program();
    const sale = defineTable({
      name: "shop_sale",
      prefix: "shop_",
      class: "main",
      columns: { name: { type: "text" } },
    });
    db.exec(
      "CREATE TABLE shop_sale (id TEXT PRIMARY KEY, version INTEGER, created_at TEXT, updated_at TEXT, deleted_at TEXT, name TEXT)"
    );
    const sales = createStore(data, sale);
    const sample = sales.insert({ name: "örnek" }).id as string;
    const real = sales.insert({ name: "gerçek" }).id as string;
    markSample(data, "shop_sale", [sample]);
    outputs.render(invoice(sample));
    outputs.render(invoice(real));
    const removed = removeSampleData(
      data,
      createTableRegistry(sale, ...Object.values(DOC_TEMPLATE_TABLES))
    );
    expect(removed).toEqual({ doctemplate_print: 1, shop_sale: 1 });
    expect(db.prepare("SELECT record_id FROM doctemplate_print").all()).toEqual(
      [{ record_id: real }]
    );
    expect(count("doctemplate_logo")).toBe(1);
  });
});

test("sentinel: a file of version 1 takes the new tables with its templates untouched", () => {
  const db = new DatabaseSync(":memory:");
  migrateDataTables(db);
  migrateModule(db, {
    name: "doctemplate",
    steps: [DOC_TEMPLATE_SCHEMA_V1_SQL],
  });
  db.exec(
    `INSERT INTO doctemplate_template (id, version, created_at, updated_at, key, name, kind, builtin, draft_source, draft_layout, search)
     VALUES ('01a26e49-0000-7000-8000-000000000001', 3, 'x', 'x', 'service.call-list', 'Arama listesi', 'report', 1, '<p></p>', '{}', '')`
  );
  const before = db.prepare("SELECT * FROM doctemplate_template").all();
  expect(migrateDocTemplateSchema(db)).toEqual({
    from: 1,
    to: DOC_TEMPLATE_SCHEMA_VERSION,
  });
  expect(db.prepare("SELECT * FROM doctemplate_template").all()).toEqual(
    before
  );
  expect(db.prepare("SELECT * FROM doctemplate_print").all()).toEqual([]);
});

test("renderRevision and renderRevisionPages refuse what is not there", () => {
  const { data } = setup();
  const store = createDocTemplateStore(data);
  const options = { title: "x", stylesheet: CSS };
  expect(refusal(() => store.renderRevision("yok", {}, options))).toMatchObject(
    { reason: "NOT_FOUND" }
  );
  expect(() => store.renderRevisionPages([], options)).toThrow(TypeError);
});
