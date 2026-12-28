# Changelog

All notable changes to this package are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the package uses
[Semantic Versioning](https://semver.org/).

## [1.9.0] - 2026-12-28

### Added

- **A file is named after whose it is.** A provider's `fileName` gives the parts of the name (`OutputName`: `of`,
  `document`, `detail`), read from what is printed as `title` is; `outputs.render`, `outputs.merge` and
  `outputs.excel` answer with them, so the PDF and the Excel file have one name. Several records in one file have the
  document's name with the detail they share, else today's day. A document drawn whole may give its own.
- **The company's bank accounts on what somebody pays.** `{{> payment}}` prints `company.bankAccounts` (`bank`, `iban`,
  `holder`; a blank holder is the company), each IBAN whole in groups of four, on a roll too. Only a template that calls
  it prints it, and a company without an account leaves no trace. A document kept before stays as it was.
- `OutputName`, `OutputSheets`, `CompanyBankAccount`, `PaidCompany`, `PAYMENT_PARTIAL`.

### Changed

- A provider's `excel` may leave `fileName` out: the file then has the provider's, else the template's name.
  `OutputFile`'s `fileName` is a text or an `OutputName`; a provider that gives a text is answered with it as before.

## [1.8.0] - 2026-12-24

### Added

- **A kept document keeps its look** (ORTAK §15). With its data, a final document now keeps the stylesheet and
  the page rules it was first printed with; a later version of the theme no longer changes it. Each look is in
  the data file once (`doctemplate_look`, its font files once in `doctemplate_font`; schema 4).
- Documents of different looks printed together (`outputs.merge`): each page is drawn with its own.
- `lookOf`, `DocumentLook`; `createDocument`'s `pageRule`, `RenderStoredOptions`' `pageRules`, a `StoredPage`'s
  `look`, `createOutputs`' `firstLook`.
- A guard: documents kept by 1.6.2 and 1.7.0 must print the same body, byte for byte, with every later version.

### Fixed

- A receipt roll no longer says it is 297 mm long: `createDocument`, `renderDocument` and the store's documents give
  `heightMm: "content"` (print measures it) unless `lengthMm` said a length, and `outputs.render` and `outputs.merge`
  give no `heightMm`.

### Upgrading

- Nothing to write: the module's step 4 adds the table, `createOutputs` does the rest.
- A document kept before has no look of its own, and the file does not say which theme printed it. The first
  `outputs.install()` after the upgrade keeps one look for all of them, and from then on they do not change either:
  that version's, or `firstLook`'s where the program's releases say which theme it was.

## [1.7.0] - 2026-12-24

### Added

- **The company's document choices** (ORTAK §15): the logo, the phone, the signature boxes, the VAT
  column, the photos and a note above the footer, kept in the data file (`doctemplate_choice`, schema 3)
  and applied by `createOutputs`. `outputs.choices` reads and saves them, `documentChoiceOps` gives the
  operations of the settings screen. A provider's `choices` says what its document does with each (`on`,
  `off`, `always`, `never`); unsaid, signatures, VAT and photos are always printed. A final document keeps
  the choices it was issued with; one printed before 1.7 prints as it did.
- `outputs.render` and `outputs.merge`: `{ keep: false }`, a preview that does not keep a final document.
- `createDocument`: `className`, more classes on the page's root.

### Changed

- `@handijitcom/document-theme` 1.7 is needed (the note, `hd-vat`, the classes that leave a part out).

### Upgrading

- Give each provider its `choices`, and the VAT cells of a line table the class `hd-vat`.
- Put `documentChoiceOps(outputs)` in the engine's operation table under `DOCUMENT_CHOICE_CHANNELS` and add
  `DOCUMENT_CHOICE_CHANNELS.save` to its writes. app-kit 8.16 then shows the section.

## [1.6.2] - 2026-12-22

### Changed

- `@handijitcom/app-kit` 8 is accepted beside 7: nothing this package uses changed in it.

## [1.6.1] - 2026-12-22

### Fixed

- No button of the template editor sends the form it stands in by itself: each says its type, and lint
  (`handijit/button-has-type`, `@handijitcom/config` 1.6) refuses one that does not.

## [1.6.0] - 2026-12-22

### Added

- `createOutputs`: a provider's `title` takes the record, the params and the data the document is
  printed with, so the preview and the file can name the customer or the document's number. A
  `title` without parameters works as before. Merged documents with different titles are named
  after the first with the number of the others (`DOC_TEMPLATE_TEXTS.outputs.merged`).

### Fixed

- The letterhead of a company with a blank name was drawn empty; it is reported as
  `company.name` missing, as one without a name is.

## [1.5.0] - 2026-12-22

### Added

- `/sqlite` `createOutputs`: a program's printed outputs over the template store. `register`,
  `install`, `render`, `merge` and `excel`, with the `decorate` and `whole` ports. Refusals
  `OUTPUT_UNKNOWN`, `LAYOUT_UNKNOWN`, `MERGE_MIXED`, `EXCEL_UNKNOWN`.
- **A final document is kept as it was first printed** (ORTAK §15): a provider's `frozen` says
  the record is final; its data, the company's letterhead with the logo and the template
  revision of every layout are stored at the first printout, and every later one, on any layout,
  comes from them. `live` lays what is born later (a cancellation's stamp, the e-document's
  number and ETTN) over the kept data.
- Schema step 2, only added to: `doctemplate_print` and `doctemplate_logo` (each logo once).
  Templates and revisions are untouched; a document printed before this version is kept at its
  next printout.
- `purgePrints(data, records, { reason })` destroys the kept printouts of disposed records. The
  kept printout of a sample record goes with the sample data.
- `callListTemplate({ key, name, texts })`: the list of people to call (arama listesi, A4).
- Store `renderRevision` and `renderRevisionPages`; pure `renderStoredPages`: pages of one
  template, each with its own revision.

## [1.4.0] - 2026-12-20

### Added

- `install` gives a built-in template the user never changed the program's new text: when no
  draft of the user's waits and every publication after the install's first one is a program
  update's (`texts.publication.programUpdate`, its note), a definition whose content differs is
  published as the next revision, and a new name renames it. A fix to a program's template now
  reaches the files already installed; a template the user published or has a draft of keeps the
  user's text, and a new required field its text does not print yet is laid over the draft as
  before.

## [1.3.4] - 2026-12-19

### Changed

- Works with `@handijitcom/app-kit` 7 (peer `|| ^7.0.0`): the license-key model (D43) changes only
  a program's start, frame and settings, nothing this package uses.

## [1.3.3] - 2026-12-18

### Changed

- Works with `@handijitcom/app-kit` 6 (peer `|| ^6.0.0`): Back is now the shell's (owner, 18 Dec 2026, S1).

## [1.3.2] - 2026-12-16

### Changed

- Accepts `@handijitcom/app-kit` 5 (peer `^1.0.0 || ^2.0.0 || ^3.0.0 || ^4.0.0 || ^5.0.0`): 5 changes only the program frame
  (D41: Eklentiler in the menu, the sign-in gate), nothing this package uses.

## [1.3.1] - 2026-12-15

### Changed

- Accepts `@handijitcom/app-kit` 4 (peer `^1.0.0 || ^2.0.0 || ^3.0.0 || ^4.0.0`): 4.0 removed only the feature
  switches and the menu limit, which this package never used.

## [1.3.0] - 2026-12-15

### Changed

- Accepts `@handijitcom/app-kit` 3 (peer `^1.0.0 || ^2.0.0 || ^3.0.0`); tests run
  against it. The smoke test installs the peers at the lockfile's versions
  (`@handijitcom/config`'s `handijit-smoke-install`).

## [1.2.0] - 2026-12-15

### Changed

- Accepts the new majors; tests and the smoke test run against ui 4 and app-kit 2. Peers:
  `@handijitcom/ui` `^3.20.0 || ^4.0.0` and `@handijitcom/app-kit` `^1.0.0 || ^2.0.0`.
- The editor marks a template with unpublished changes in the `warning` tone (was `ink`).

## [1.1.0] - 2026-12-13

### Added

- `DOC_TEMPLATE_MODULE` from `/sqlite`: the module (`doctemplate`) for `@handijitcom/engine-kit`'s
  migration chain, so an engine declares it without an adapter.

## [1.0.0] - 2026-12-12

The first release as `@handijitcom/doc-template`, rebuilt from `@handijit/doc-template` 0.1.4.
The template language, its formats, escaping, the store's behaviour and the editor are those of
0.1.4; the differences are below.

### Changed

- The look is `@handijitcom/document-theme`'s (D29): `createDocument` takes the document
  stylesheet (`stylesheet`, `readDocumentCss()` of `@handijitcom/print/node`), the theme's page
  rule (`pageStyle`) and the paper's classes; `pageNumbers` and `runningHead` pass to the theme.
- `{{> letterhead}}` is the theme's `renderLetterhead`, `{{> footer}}` (new) its `renderFooter`,
  from the data's `company` and `document`; only the user's company is shown (D30).
- Papers are the theme's (`PaperName`, labels and the key tag included).
- Charts take the theme's ink scale and body face; barcodes `@handijitcom/print` 1.0's face.
- `phone` groups `0532 123 45 67`, as `@handijitcom/tr` 1.1 does. `words` spells the number
  with `@handijitcom/tr`'s `liraInWords` and keeps 0.1.4's unit, "Türk lirası".
- A template's `margin` passes to the theme's `pageStyle` (`margins`, `document-theme` 1.2).
- The store refuses with `DocTemplateStoreError`, `@handijitcom/data`'s `ServiceError`, in the
  ORTAK §10 codes (`NOT_FOUND`, `CONFLICT`, `INVALID`, `WRONG_STATUS`) with the old code as
  `reason`; a template the language refuses at publish or print is `INVALID` (`TEMPLATE`).
- `renderStoredForm`, the store's `renderForm` and the editor take `stylesheet`.
- `stockLabelFormTemplate` takes the theme's label names (`label-40x30`).
- Peers: `@handijitcom/app-kit` 1, `data` 2, `decimal` 1, `document-theme` 1.2, `formula` 1,
  `print` 1, `tr` 1.1, `ui` 3.20.

### Removed

- `DOCUMENT_CSS`, `PAPER_SIZES`, `letterheadHtml` and the package's own paper sizes, custom
  page sizes and letterhead labels: the theme's instead.
- The data contract gate (`npm run contract`) and the Electron smoke test.

### Fixed

- The store found a template whose key looks like an id only by its id, so `get(key)` refused it
  with `NOT_FOUND`.
