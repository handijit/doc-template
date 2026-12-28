# @handijitcom/doc-template

[![npm version](https://img.shields.io/npm/v/@handijitcom/doc-template.svg)](https://www.npmjs.com/package/@handijitcom/doc-template)
[![license](https://img.shields.io/npm/l/@handijitcom/doc-template.svg)](./LICENSE)

Document templates for Han Dijit desktop programs: invoice views, work orders, receipts,
intake and delivery slips, contracts, certificates and letters. A safe template language
fills them from a record; `@handijitcom/document-theme` gives them their one corporate look on
A4, A5, 80 mm rolls, cards and labels; a versioned store keeps the program's and the user's
templates; an editor lets the user change them.

- **A safe language.** Fields, loops, conditions in `@handijitcom/formula`'s language, partials,
  formats. No `eval`, no access to a prototype or a method, HTML escaping that cannot be turned
  off.
- **The data contract's numbers.** Money, prices, quantities, rates and dates through the
  company's formatters (`createFormat` of `@handijitcom/app-kit`); Turkish case, amounts in
  words, phone and IBAN through `@handijitcom/tr`.
- **No look of its own (ORTAK §15).** The page sizes, the letterhead, the footer and every class are
  `@handijitcom/document-theme`'s. A document shows only the user's company.
- **Closed documents.** No script runs and nothing loads: images and fonts travel inside the
  document.
- **A versioned store** (`/sqlite`) and **an editor** (`/react`) on `@handijitcom/ui` 3.
- 471 tests, 100 % coverage.

## Table of contents

- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [The template language](#the-template-language)
- [Conditions](#conditions)
- [Formats](#formats)
- [Documents](#documents)
- [Pre-printed forms](#pre-printed-forms)
- [The template store](#the-template-store)
- [Printed outputs](#printed-outputs)
- [The template editor](#the-template-editor)
- [Errors and refusals](#errors-and-refusals)
- [Semantics](#semantics)
- [Security](#security)
- [Bundle size](#bundle-size)
- [Contributing](#contributing)
- [Releasing](#releasing)
- [License](#license)

## Requirements

Node.js 24 or later (the `sqlite` entry uses `node:sqlite` through `@handijitcom/data`),
Electron's renderer or any evergreen browser.

## Installation

```bash
npm install @handijitcom/doc-template @handijitcom/app-kit @handijitcom/data \
  @handijitcom/decimal @handijitcom/document-theme @handijitcom/formula \
  @handijitcom/print @handijitcom/tr @handijitcom/ui
```

`react` is needed only for the `/react` entry.

## Quick start

```ts
import { renderDocument } from "@handijitcom/doc-template";
import { readDocumentCss } from "@handijitcom/print/node";
import { printHtmlToPdf } from "@handijitcom/print/electron";

// Once, where files can be read: ui's tokens and fonts and the theme's stylesheet.
const stylesheet = readDocumentCss();

const document = renderDocument(
  `{{> letterhead}}
<table class="hd-table">
{{#each lines as line}}<tr><td>{{line.name}}</td><td class="num">{{line.total | money}}</td></tr>
{{/each}}</table>
{{> footer}}`,
  {
    company: {
      name: "Örnek Oto Servis",
      address: "Sanayi Cad. 48\nPendik / İstanbul",
    },
    document: { title: "SERVİS İŞ EMRİ", subtitle: "ÖOS2026000184" },
    lines: [{ name: "Yağ filtresi", total: 45000 }],
  },
  { title: "İş emri ÖOS2026000184", stylesheet, paper: "A4", pageNumbers: true }
);
document.missing; // [] — the fields that had no value
await printHtmlToPdf(createWindow, document); // { html, widthMm, heightMm }
```

## The template language

| Written                                                          | What it does                                                                                                                                |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `{{customer.name}}`                                              | The field's value; escaped in an HTML template.                                                                                             |
| `{{total \| money}}`                                             | The value through a format; formats chain left to right.                                                                                    |
| `{{qty \| quantity:3:"kg"}}`                                     | Values given to a format: a quoted text (`"…"` or `'…'`, `\` takes the next character), a whole number, or a field (`money:line.currency`). |
| `{{#if paid}}…{{else if partial}}…{{else}}…{{/if}}`              | The first branch whose condition holds; `{{else}}` is optional.                                                                             |
| `{{#unless paid}}…{{else}}…{{/unless}}`                          | The opposite of `if`.                                                                                                                       |
| `{{#each lines as line}}…{{else}}…{{/each}}`                     | Once per item, read as `line`; `else` when the list is empty or absent.                                                                     |
| `{{@index}}` `{{@number}}` `{{@first}}` `{{@last}}` `{{@count}}` | The innermost loop's position from 0 and from 1, first, last, and the number of items.                                                      |
| `{{> letterhead}}`, `{{> footer}}`                               | The theme's letterhead and footer, drawn from the data's `company` (and `document.title`, `document.subtitle`).                             |
| `{{> payment}}`                                                  | The company's bank accounts (`company.bankAccounts`: `bank`, `iban`, `holder`) for a document somebody pays; nothing without one.           |
| `{{> name}}`                                                     | A partial the program gives (`partials`); it reads the same data and loop items. One named as a built-in replaces it.                       |
| `{{! note }}`, `{{!-- note with }} --}}`                         | A comment.                                                                                                                                  |
| `\{{`                                                            | Writes `{{`.                                                                                                                                |

Field names take letters of any script, digits, `_` and `-`, joined by dots; a number after a
dot is a list index (`lines.0.name`). A block, `else`, a comment or a partial alone on its line
takes the line with it. Blocks nest up to 32 deep. `syntax: "fields"` reads only `{{name}}`
placeholders (a message template) and writes everything else as it is.

The theme's partials print the company's `name`, `legalName`, `address`, `taxOffice`,
`taxNumber`, `mersisNumber` and `logo` (a base64 `data:image` URL) in the letterhead, and its
`name`, the last line of its `address`, `phone` and `email` in the footer; nothing else of the
company is read. A company without a name is listed as missing (`company.name`) and draws
nothing; a field the theme refuses (a logo that is not a `data:image` URL) is `invalid-value`
at the partial's tag.

## Conditions

A condition that is one field name is that field's truth. Anything else after `#if`,
`#unless` or `else if` is a `@handijitcom/formula` expression; the fields it reads are declared
with their types when the template is compiled:

```ts
const reminder = compileTemplate(
  `{{#if tutar >= 1000 ve değil ödendi}}Ödenmemiş borç: {{tutar | money}}{{else}}Borç yok.{{/if}}`,
  {
    mode: "text",
    conditions: {
      variables: {
        tutar: { type: "number", scale: 2 },
        ödendi: { type: "boolean" },
      },
    },
  }
);
reminder.render({ tutar: 150000, ödendi: false }).output; // "Ödenmemiş borç: 1.500,00 TL"
```

Every declared field is nullable: an absent field is `boş` and a comparison with it does not
hold. `BUGÜN()` reads the render's `today` (the company's day); nothing reads a clock. An
expression formula refuses is `invalid-condition` at compile time, at the mistake's own line
and column with formula's sentence; a problem the data makes (a division by zero) is
`condition-failed` at render time. Write spaces around operators: `{{#if tutar-1}}` is the
field `tutar-1`.

## Formats

Every number is a safe integer at the data contract's scale (`@handijitcom/decimal`); `null`
shows the format's empty mark (`–`). `RenderOptions.format` gives the company's formatters
(`createFormat` of `@handijitcom/app-kit`: time zone, `₺`); the default is the Turkish one in
Europe/Istanbul.

| Format                                        | Takes                                                | Example                                                        |
| --------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| `money[:currency]`, `amount[:currency]`       | `Kurus`                                              | `123456` → `1.234,56 TL`; `amount` → `1.234,56`                |
| `price[:currency]`                            | `Price4`                                             | `123000` → `12,30`                                             |
| `quantity:decimals[:unit]`                    | `Qty4`, the unit's 0–4 decimals                      | `25000`, `quantity:3:"kg"` → `2,5 kg`                          |
| `scaled:scale[:min[:max]]`, `number`          | any scale 0–20; a whole number                       | `125000`, `scaled:4:2` → `12,50`; `1234567` → `1.234.567`      |
| `rate`, `pct`, `ppm`                          | `Rate6`, `Pct2`, `Ppm`                               | `2000 \| pct` → `%20`                                          |
| `day`, `datetime`                             | a calendar day or an instant, in the company's zone  | `"2026-11-10T22:30:00.000Z"` → `11.11.2026 01:30`              |
| `words`                                       | a lira amount in kuruş (`liraInWords`)               | `123456` → `bin iki yüz otuz dört Türk lirası elli altı kuruş` |
| `upper`, `lower`, `title`                     | a text, the Turkish way                              | `"istanbul ılık" \| upper` → `İSTANBUL ILIK`                   |
| `phone`, `iban`                               | a Turkish number grouped; anything else as it is     | `"05321234567"` → `0532 123 45 67`                             |
| `default:text`                                | stands in for an absent, `null` or empty value       | `{{note \| default:"—"}}`                                      |
| `yesno[:yes[:no]]`                            | `true` / `false`                                     | `true` → `Evet`                                                |
| `image`                                       | a base64 `data:image/…` URL                          | `<img src="{{logo \| image}}">`                                |
| `qr[:ecc]`, `barcode`                         | a text; QR or Code 128 by `@handijitcom/print`       | `<img class="hd-code" src="{{code \| qr}}">`                   |
| `verification`                                | a verification code                                  | `"ABCDEFGH2345"` → `ABCD-EFGH-2345`                            |
| `barchart[:w[:h]]`, `linechart`, `radarchart` | `{ labels, series, scale?, min?, max? }`; size in mm | `<img class="hd-chart" src="{{skills \| radarchart}}">`        |

A chart is an SVG image drawn in the theme's ink scale and body face (`@handijitcom/ui/design`),
a dash pattern per series. A value a format cannot take (a fraction for `money`, a date it
cannot read) is `invalid-value`: a wrong number on paper is worse than an error. A field given
as a format's value that has no value leaves the output out and is listed as missing.

The program's own formats go in `filters` (a function from the value to a text, a whole number
or nothing); their output is escaped like every other value.

## Documents

| Function                                                                                              | What it gives                                                                                                             |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `compileTemplate(source, options?)`                                                                   | A `CompiledTemplate`: `render(data, options?)`, `fields` (what it reads, `lines[].price` for a loop's items), `partials`. |
| `renderTemplate(source, data, options?)`                                                              | Compile and render once: `{ output, missing }`.                                                                           |
| `templateFields(source, options?)`                                                                    | The fields a template reads.                                                                                              |
| `createDocument(body, options)`                                                                       | A whole printable document around HTML: `{ html, widthMm, heightMm }`; a roll's `heightMm` is `"content"`.                |
| `renderDocument(template, data, options)`                                                             | A template rendered into a document, with `missing`.                                                                      |
| `renderDocumentPages(template, records, options)`                                                     | One record per page (`hd-sheet`): a class's cards, a day's receipts.                                                      |
| `escapeHtml(value)`                                                                                   | A text or a finite number made safe for an element or a quoted attribute; control characters dropped.                     |
| `createVerificationCode`, `normalizeVerificationCode`, `isVerificationCode`, `formatVerificationCode` | Twelve characters a person reads off paper (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`).                                          |

Document options (`DocumentOptions`):

| Option        | Type                           | Default     |                                                                                                                     |
| ------------- | ------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `title`       | `string`                       | —           | The PDF's name and the print queue's.                                                                               |
| `stylesheet`  | `string`                       | —           | The document stylesheet: `readDocumentCss()` of `@handijitcom/print/node` (ui's tokens and fonts, the theme).       |
| `paper`       | `PaperName`                    | `A4`        | A paper of `@handijitcom/document-theme`: A4, A5 (upright and landscape), 80 and 58 mm rolls, CR80 cards, labels.   |
| `lengthMm`    | `number`                       | the content | A roll's length.                                                                                                    |
| `margin`      | `number \| Partial<MarginsMm>` | the paper's | The margins in millimetres (the theme's `pageStyle` `margins`): for paper that comes printed, such as a letterhead. |
| `pageNumbers` | `boolean`                      | `false`     | "Sayfa n / m"; sheets only.                                                                                         |
| `runningHead` | `string`                       | none        | The continuation pages' head; sheets only.                                                                          |
| `lang`        | `string`                       | `tr`        | The document's language.                                                                                            |
| `css`         | `string`                       | `""`        | A template's own CSS, after the theme's.                                                                            |

The page size, margins and `@page` rule are the theme's `pageStyle`; the body carries the
paper's classes (`hd-doc hd-doc--a4`). Templates write the theme's classes (`DOC_CLASSES`):
`hd-section`, `hd-boxes`, `hd-field`, `hd-table`, `hd-totals`, `hd-signs`, `hd-card`, `hd-label`…
Render options (`RenderOptions`): `format`, `missing` (`empty` or `keep`), `maxLength`
(10,000,000), `today`, `required` (fields that must hold a value, or `required-empty`).

## Pre-printed forms

A form (a cheque leaf, a note, a label) is a layout of items in millimetres
(`@handijitcom/print`'s `LabelTemplate`). `renderStoredForm(stored, data, { stylesheet,
offsets?, dpi?, sheet?, required? })` fills it as one page in the theme's look;
`formTemplateFields` lists what it binds. `promissoryNoteFormTemplate()` and
`stockLabelFormTemplate("label-40x30", "paper", { secondQr? })` are starter definitions.

## The template store

`@handijitcom/doc-template/sqlite` runs in the data process over the program's
`@handijitcom/data` context. Its tables are `doctemplate_template` (main),
`doctemplate_revision` (ledger), `doctemplate_print` (ledger), `doctemplate_logo` and
`doctemplate_look` with `doctemplate_font` (content: a kept document's logo, stylesheet and fonts, each once),
made by `migrateDocTemplateSchema(db)` after `migrateDataTables` (version in
`doctemplate_schema`).

```ts
import { createDataContext } from "@handijitcom/data/sqlite";
import {
  createDocTemplateStore,
  migrateDocTemplateSchema,
} from "@handijitcom/doc-template/sqlite";

migrateDocTemplateSchema(db);
const templates = createDocTemplateStore(createDataContext(db, { actor }), {
  compile: { filters, partials, conditions }, // what a template may use
});
templates.install(ENGINE_TEMPLATES); // every start: adds what is missing, updates what the user never changed
const printed = templates.render("service.work-order", data, {
  title: "İş emri",
  stylesheet,
});
printed.revisionId; // goes on the document: a reprint looks the same
```

For an engine's migration chain, `DOC_TEMPLATE_MODULE` (same entry) declares the module as
`@handijitcom/engine-kit`'s `defineEngineModule` takes it: `doctemplate`, layer `infrastructure`,
its tables and steps, nothing before it but `data` and `enginekit`.

| Method                                                | What it does                                                                                                                                                                                                                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `install(definitions)`                                | The program's templates that are missing, published; a built-in template the user never changed takes the program's new text as the next revision (note `texts.publication.programUpdate`); otherwise its new required fields laid over it. |
| `create(definition)`                                  | A template of the user's own, a draft.                                                                                                                                                                                                      |
| `list({ kind? })`, `get(idOrKey)`                     | Live templates with their draft, the revision in print and `hasUnpublishedChanges`.                                                                                                                                                         |
| `saveDraft(id, version, patch)`                       | `name`, `source`, `css`, `paper`, `lengthMm`, `margin`, `required`, `values` (the institution's own text for the required fields), a form's `form`.                                                                                         |
| `discardDraft`, `restoreRevision`                     | The draft back to the revision in print, or to an earlier one.                                                                                                                                                                              |
| `publish(id, version, { note? })`                     | The draft as the next revision: it must compile, keep every required field, and differ from what is in print.                                                                                                                               |
| `revisions(id)`, `revision(id)`, `published(idOrKey)` | The history, one revision, the one in print.                                                                                                                                                                                                |
| `renderRevision`, `renderRevisionPages`               | A given revision printed; pages each with their own revision.                                                                                                                                                                               |
| `render`, `renderPages`, `renderForm`                 | The revision in print, printed, with its `revisionId`.                                                                                                                                                                                      |
| `remove(id, version)`                                 | A template of the user's own (soft delete); a built-in one is refused.                                                                                                                                                                      |

Every write goes through data's record store: journaled, synced, under the optimistic lock
(`version`).

## Printed outputs

`createOutputs` (`/sqlite`) prints a program's records. Modules register providers; the package
knows no record, channel or term, and the engine wraps the functions in its own operations.

```ts
const outputs = createOutputs({
  data, // the store's context
  store: templates,
  company: () => letterhead(), // DocumentCompany, read when a document needs it
  stylesheet,
  decorate: (item, values) => ({ ...values, terms }), // optional: what every template reads
  whole: (item) => labelDesign(item), // optional: a document drawn elsewhere, or null
});
outputs.register({
  code: "invoice",
  layouts: { A4: INVOICE_TEMPLATE, "receipt-80": INVOICE_ROLL }, // the first is the default
  data: (id, company, params, layout) => invoiceData(id, company),
  // optional: the name over the preview and of the file, from the data that is printed
  title: (id, params, printed) => `Fatura ${printed.document.subtitle}`,
  // optional: the parts of the file's name, for the PDF and the Excel file alike
  fileName: (id, params, printed) => ({
    of: printed.party.name,
    document: "Fatura",
    detail: printed.document.subtitle,
  }),
  excel: (id, params) => ({ tables }), // optional; a `fileName` of its own goes first
  frozen: (id) => isIssued(id),
  live: (id) => ({ facts: { stamp, eDocumentNumber, eDocumentUuid } }),
});
outputs.install(); // every start, after the providers
outputs.render({ output: "invoice", record: id, layout: "A4" });
outputs.merge([
  { output: "invoice", record: a },
  { output: "invoice", record: b },
]);
outputs.excel({ output: "invoice", record: id });
```

**What the company switches on its documents** (ORTAK §15). `outputs.choices` keeps the company's
choices in the data file: the logo, the phone, the signature boxes (`hd-signs`), the VAT column
(cells with `hd-vat`), the photos (`hd-photos`) and a note of up to 400 characters above the footer
(`{{> footer}}`). Each provider's `choices` says what its document does with one: `on` or `off` (the
company chooses; printed or left out until it does), `always` (what the law wants there) or `never`.
Unsaid, the logo, the phone and the note are `on`, the rest `always`: an engine that forgets one never
drops what the law wants. Keep an engine's rules in one table, by document:

```ts
const DOCUMENT_RULES: Record<string, DocumentChoiceRules> = {
  delivery: { signs: "off", phone: "always", photos: "on" },
  quote: { vat: "on" },
};
```

The settings screen offers a choice only when a document's rules allow it and, for the signatures, the VAT
and the photos, one of its templates prints it (`hd-signs`, `hd-vat`, `hd-photos`).

A final document keeps the choices it was issued with. `documentChoiceOps(outputs)` gives the work
of the two operations app-kit's settings screen calls (`DOCUMENT_CHOICE_CHANNELS`); the engine puts them
in its own table, `save` a write with an undo step:

```ts
operationTable(world, "core", {
  [DOCUMENT_CHOICE_CHANNELS.get]: operation({
    input: z.unknown(),
    run: choices.get,
  }),
  [DOCUMENT_CHOICE_CHANNELS.save]: operation({
    input: z.unknown(),
    undo: "Belge seçenekleri değişti",
    run: choices.save,
  }),
});
```

**A final document never changes.** When `frozen` answers `true`, the first `render` or `merge`
keeps the data, the letterhead with the logo and the template revision of every
layout; every later printout, on any layout, comes from them. So:

- `render` and `merge` write. A document that cannot be printed is not kept.
- A preview does not have to keep it: `render(item, { keep: false })` draws a document not printed yet as
  it stands and writes nothing; a kept one shows its kept copy. Call it again without `keep` when the
  document goes to the printer or into a PDF, and print what that call gives.
- The kept copy is found by output and record, not by `params` or `layout`: `data` gives what
  every layout reads. A record with several documents of one output, or one that can be opened
  again and finalised anew, answers a text naming the document (`"2026-12-01"`).
- `live` is read at every printout and laid over the data field by field: the cancellation's
  stamp, the e-document's number and ETTN. Lists and values are replaced, objects merged. A
  template with no stamp of its own shows one in the letterhead's `document.subtitle`.
- Leave `frozen` out for drafts, labels, lists and statements.
- `decorate`'s result is kept with the document. The stylesheet and the program's formats and
  partials are the running version's; `title` and `fileName` are too, but read the kept data
  (`printed`).
- `fileName` gives a file's name in parts (`of`, `document`, `detail`), in the answer of `render`,
  `merge` and `excel`; the program writes them as one (app-kit's `outputFileName`). Several records in
  one file have no `of`: the document and the detail they share, else today's day.
- Merged documents with different titles are named after the first ("… ve 2 belge daha",
  `texts.outputs.merged`).
- `merge` prints each page with its own revision, on the first page's paper.
- The values must have a JSON form (no `bigint`).

**Disposal.** `purgePrints(data, recordIds, { reason })` destroys the kept printouts of the given
records and their values in the journal, and leaves a tombstone. Call it in the disposal's
transaction with every record whose documents name the person; an anonymised record that stays is
kept again, as it then stands, at its next printout. The kept printout of a sample record is
marked as sample data and goes with it (`removeSampleData`).

`callListTemplate({ key?, name?, texts? })` (the pure entry) is the list of people to call; its
data is `company`, `document` and `rows` (`position`, `account`, `phone`, `title`, `dueOn`).

## The template editor

`@handijitcom/doc-template/react` and `@handijitcom/doc-template/styles.css` (after ui's and
app-kit's stylesheets):

```tsx
<TemplateEditor
  template={template}
  revisions={revisions}
  stylesheet={documentCss} // read once in main, passed over IPC
  fields={[{ name: "kisi.ad", label: "Kişinin adı" }]}
  sample={sampleRecord}
  compile={{ filters, partials, conditions }}
  format={companyFormat}
  onSave={(patch) => bridge.saveDraft(template.id, template.version, patch)}
  onPublish={(note, { version }) =>
    bridge.publish(template.id, version, { note })
  }
  onDiscard={() => bridge.discardDraft(template.id, template.version)}
  onRestore={(revisionId) =>
    bridge.restoreRevision(template.id, template.version, revisionId)
  }
  problem={refusal}
/>
```

The template's text with its fields and formats a click away, its CSS and paper (the theme's
papers), the first error at its line and column ("Hataya git"), a preview in an
`<iframe sandbox srcdoc>`, a box for each required field's institution text, and the actions
on ⌘S and ⌘↵ (`WriteButton`s, greyed while read-only). `checkDraft` is the same check without
the screen. The words are `DOC_TEMPLATE_EDITOR_TEXTS`, laid over by `DocTemplateTextsProvider`.

## Errors and refusals

- **`TemplateError`** (the language): `code` (`unclosed-tag`, `invalid-path`, `unknown-filter`,
  `invalid-condition`, `invalid-value`, `condition-failed`, `required-empty`, …), `partial`,
  `offset`, `line`, `column`, `subject`, and a Turkish message ("Satır 2, sütun 19: “para” diye
  bir biçim yok."). `DOC_TEMPLATE_TEXTS.errors` holds the sentences; `texts` replaces them.
- **`DocTemplateStoreError`** (the store): `@handijitcom/data`'s `ServiceError` with the ORTAK
  §10 codes and `reason` (also `details.reason`):

| `code`         | `reason`                                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `NOT_FOUND`    | `NOT_FOUND`, `OUTPUT_UNKNOWN`                                                                           |
| `CONFLICT`     | `KEY_TAKEN`                                                                                             |
| `INVALID`      | `INVALID_INPUT`, `REQUIRED_FIELD_REMOVED`, `TEMPLATE`, `LAYOUT_UNKNOWN`, `MERGE_MIXED`, `EXCEL_UNKNOWN` |
| `WRONG_STATUS` | `NOT_PUBLISHED`, `NO_CHANGES`, `BUILTIN`                                                                |

`TEMPLATE` is a template the language refuses at publish or print, its position in `details`
(`template`, `line`, `column`, `offset`, `partial`, `subject`). A stale `version` is data's
`VERSION_CONFLICT`. Programmer mistakes (a wrong option) are `TypeError` and `RangeError`.

## Semantics

| Situation                                               | What happens                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------- |
| A text, a safe integer, a bigint                        | Printed as it is.                                                 |
| `true` / `false`                                        | `Evet` / `Hayır`.                                                 |
| `null`                                                  | Nothing; a format shows its empty mark.                           |
| Absent                                                  | Nothing (or the tag with `missing: "keep"`), listed in `missing`. |
| A fraction, an object, a list printed                   | `invalid-value`.                                                  |
| A one-field condition                                   | False for absent, `null`, `false`, `0`, `NaN`, `""` and `[]`.     |
| `{{#each}}` over anything but a list                    | `invalid-value`; absent, `null` or empty takes `else`.            |
| `toString`, `constructor`, `__proto__`, a class's field | Missing: only own fields of arrays and plain objects are read.    |

## Security

- **No code runs.** No `eval`; a condition is parsed by `@handijitcom/formula`'s own parser and
  reads only the declared fields; a format is a function the program registered.
- **Every value is escaped** in an HTML template, the output of every format included.
- **Only data is read**: own fields of arrays and plain objects.
- **A document is closed**: `default-src 'none'; style-src 'unsafe-inline'; img-src data:;
font-src data:; base-uri 'none'; form-action 'none'`, and neither the stylesheet nor the
  template's CSS can close its `<style>`.
- **Bounded**: 32 nested blocks, 16 parts to a field, no partial cycles, `maxLength`.

## Bundle size

From `npm run size`:

| File               | Raw       | Gzip     |
| ------------------ | --------- | -------- |
| `build/index.mjs`  | 108.44 kB | 30.51 kB |
| `build/sqlite.mjs` | 34.80 kB  | 9.39 kB  |
| `build/react.mjs`  | 17.28 kB  | 5.18 kB  |
| `build/styles.css` | 2.69 kB   | 0.70 kB  |

## Contributing

```bash
npm install
npm run verify
```

`verify` runs lint (ESLint, Prettier), the layer check, the type check, the tests with 100 %
coverage, the build, the build checks, the size budgets, publint and attw, and the tarball
smoke test.

## Releasing

Update `CHANGELOG.md`, raise the version with `npm version`, push `master`: the publish
workflow runs the same gates and publishes a version that is not on npm yet.

## License

[MIT](./LICENSE) © Han Dijit
