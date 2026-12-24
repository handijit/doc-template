// Writes what a published version prints for the guard of kept documents (__tests__/sqlite/kept.test.ts).
// Usage: node scripts/kept-fixture.cjs <folder whose node_modules holds that version> <version>
// Run it once per release that changed how a body is drawn; a fixture is never written again.
const { writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const [, , folder, version] = process.argv;
const from = createRequire(join(folder, "package.json"));
const { createDataContext, migrateDataTables } = from(
  "@handijitcom/data/sqlite"
);
const { callListTemplate } = from("@handijitcom/doc-template");
const { createDocTemplateStore, createOutputs, migrateDocTemplateSchema } =
  from("@handijitcom/doc-template/sqlite");

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const COMPANY = {
  name: "Örnek Klinik",
  legalName: "Örnek Sağlık Hizmetleri Ltd. Şti.",
  address: "Çınar Sokak 4\nKayapınar / Diyarbakır",
  taxOffice: "Gökalp",
  taxNumber: "1234567890",
  mersisNumber: "0123456789012345",
  phone: "0412 000 00 00",
  email: "bilgi@example.com",
  website: "example.com",
  logo: PNG,
};
const chart = {
  labels: ["Okuma", "Yazma", "Dinleme"],
  series: [
    { name: "Bu dönem", values: [8550, 7000, 9000] },
    { name: "Geçen dönem", values: [7000, 6000, 8000] },
  ],
  scale: 2,
  max: 10000,
};

/** Every built-in format with its usual arguments, and what a template is built of. */
const EVERYTHING = `{{> letterhead}}
<table class="hd-table"><tbody>
{{#each lines as line}}<tr><td>{{line.name}}</td><td class="num">{{line.total | money}}</td><td class="hd-vat">{{line.rate | rate}}</td></tr>
{{else}}<tr><td>Satır yok</td></tr>{{/each}}
</tbody></table>
{{#if paid}}<p>Ödendi</p>{{else}}<p>Kalan {{left | money:"USD"}}</p>{{/if}}{{#unless paid}}<p>{{missing | default:"–"}}</p>{{/unless}}
<p>{{left | amount}} {{left | words}} {{price | price}} {{price | price:"EUR"}} {{quantity | quantity:3:"kg"}} {{big | number}} {{ratio | number}} {{ratio | scaled:4:2}}</p>
<p>{{ratio | pct}} {{ratio | ppm}} {{on | day}} {{at | datetime}} {{word | upper}} {{word | lower}} {{word | title}} {{phone | phone}} {{iban | iban}} {{paid | yesno:"Var":"Yok"}} {{code | verification}}</p>
<img src="{{photo | image}}"><img src="{{code | qr}}"><img src="{{code | barcode}}">
<img src="{{chart | barchart}}"><img src="{{chart | linechart:120:50}}"><img src="{{chart | radarchart:60}}">
<div class="hd-signs"><div class="hd-sign">İmza</div></div>
{{> footer}}`;
const DATA = {
  document: { title: "FATURA", subtitle: "FTR-2026-000001" },
  lines: [
    { name: "Muayene <ilk> & kontrol", total: 40000, rate: 1000 },
    { name: "Işık tedavisi", total: 125050, rate: 2000 },
  ],
  paid: false,
  left: 165050,
  price: 1234567,
  quantity: 25000,
  big: 1234567,
  ratio: 1250,
  on: "2026-12-24",
  at: "2026-12-24T07:30:00.000Z",
  word: "ışık İĞNE çalışması",
  phone: "05321234567",
  iban: "TR330006100519786457841326",
  code: "ABCDEFGH2345",
  photo: PNG,
  chart,
  rows: [
    {
      position: 1,
      account: "Can Er",
      phone: "05321234567",
      title: "Bakım",
      dueOn: "2026-12-14",
    },
    {
      position: 2,
      account: "Ada Su",
      phone: null,
      title: "Aşı",
      dueOn: "2026-12-15",
    },
  ],
};

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateDocTemplateSchema(db);
let now = Date.parse("2026-12-24T07:00:00.000Z");
const data = createDataContext(db, { now: () => (now += 1) });
const outputs = createOutputs({
  data,
  store: createDocTemplateStore(data),
  company: () => COMPANY,
  stylesheet: "",
});
const template = (key, source, paper) => ({
  key,
  name: "Belge",
  kind: "report",
  paper,
  source,
});
const layouts = {
  everything: {
    A4: template("everything.a4", EVERYTHING, "A4"),
    A5: template("everything.a5", EVERYTHING, "A5"),
    "receipt-80": template("everything.80", EVERYTHING, "receipt-80"),
  },
  "call-list": { A4: callListTemplate() },
};
const cases = {
  full: {},
  bare: { company: { name: "Örnek Klinik" }, lines: [], paid: true },
};
for (const [code, papers] of Object.entries(layouts))
  outputs.register({
    code,
    layouts: papers,
    data: (record, company) => ({ company, ...DATA, ...cases[record] }),
    frozen: () => true,
    choices: { signs: "on", vat: "on" },
  });
outputs.install();
// Since 1.7: what the company leaves out and its note.
outputs.choices?.save({
  phone: false,
  signs: false,
  note: "Bizi seçtiğiniz için teşekkürler.",
});
const bodyOf = ({ html }) => html.slice(html.indexOf("<body"));
const printed = Object.entries(layouts).flatMap(([output, papers]) => [
  ...Object.keys(papers).flatMap((layout) =>
    Object.keys(cases).map((record) => ({
      items: [{ output, record, layout }],
      body: bodyOf(outputs.render({ output, record, layout })),
    }))
  ),
  {
    items: Object.keys(cases).map((record) => ({ output, record })),
    body: bodyOf(
      outputs.merge(Object.keys(cases).map((record) => ({ output, record })))
    ),
  },
]);
const rowsOf = (table) => db.prepare(`SELECT * FROM ${table}`).all();
const tables = Object.fromEntries(
  [
    "doctemplate_template",
    "doctemplate_revision",
    "doctemplate_logo",
    "doctemplate_print",
  ].map((table) => [table, rowsOf(table)])
);
writeFileSync(
  join(__dirname, "..", "__tests__", "fixtures", `kept-${version}.json`),
  `${JSON.stringify({ version, layouts, tables, printed })}\n`
);
