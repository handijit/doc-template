#!/bin/sh
# The gate measures the source; this measures the tarball a consumer installs. It packs the built
# package, installs the tarball into an empty project with its peers, and loads every entry by
# its published name as an ES module and as CommonJS, then runs real work through each: a
# template rendered into a document in the theme's look (the stylesheet read by
# @handijitcom/print/node), a template published and printed from the store on SQLite, and the
# editor's draft check. Run it after `npm run build`. Network access is needed for the peers.
set -e

ROOT="$(pwd)"
TARBALL="$ROOT/$(npm pack --silent | tail -n 1)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"; rm -f "$TARBALL"' EXIT
cd "$WORK"
npm init -y >/dev/null
npx --prefix "$ROOT" handijit-smoke-install "$ROOT" --tarball "$TARBALL" @handijitcom/app-kit \
  @handijitcom/data @handijitcom/date @handijitcom/decimal @handijitcom/document-theme \
  @handijitcom/formula @handijitcom/print @handijitcom/tr @handijitcom/tr-codes @handijitcom/ui \
  react react-dom react-bootstrap-icons

cat > esm.mjs <<'JS'
import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import { renderDocument, TemplateError } from "@handijitcom/doc-template";
import { checkDraft, TemplateEditor } from "@handijitcom/doc-template/react";
import {
  createDocTemplateStore,
  createOutputs,
  migrateDocTemplateSchema,
} from "@handijitcom/doc-template/sqlite";
import { readDocumentCss } from "@handijitcom/print/node";

const stylesheet = readDocumentCss();
const data = {
  company: { name: "Örnek Oto Servis", address: "Sanayi Cad. 48\nPendik / İstanbul" },
  document: { title: "SERVİS İŞ EMRİ" },
  lines: [{ name: "Yağ <filtresi>", total: 45000 }],
};
const source =
  "{{> letterhead}}<table class=\"hd-table\">{{#each lines as line}}<tr><td>{{line.name}}</td><td class=\"num\">{{line.total | money}}</td></tr>{{/each}}</table>{{> footer}}";
const document = renderDocument(source, data, { title: "İş emri", stylesheet, paper: "A4" });
if (
  !document.html.includes("hd-letterhead__name\">Örnek Oto Servis<") ||
  !document.html.includes("Yağ &lt;filtresi&gt;") ||
  !document.html.includes("450,00 TL") ||
  !document.html.includes("data:font/woff2;base64,")
)
  throw new Error("ESM: the pure entry is broken");

const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateDocTemplateSchema(db);
const context = createDataContext(db);
const store = createDocTemplateStore(context);
store.install([{ key: "service.work-order", name: "İş emri", kind: "work_order", source }]);
const printed = store.render("service.work-order", data, { title: "İş emri", stylesheet });
if (printed.html !== document.html || typeof printed.revisionId !== "string")
  throw new Error("ESM: the sqlite entry is broken");
let company = data.company;
const outputs = createOutputs({ data: context, store, stylesheet, company: () => company });
outputs.register({
  code: "work-order",
  layouts: { A4: { key: "service.work-order", name: "İş emri", kind: "work_order", source } },
  data: (_record, head) => ({ ...data, company: head }),
  frozen: () => true,
});
const issued = outputs.render({ output: "work-order", record: "1" });
company = { name: "Yeni Unvan" };
if (issued.html !== document.html || outputs.render({ output: "work-order", record: "1" }).html !== issued.html)
  throw new Error("ESM: a final document is not kept");

const check = checkDraft(store.get("service.work-order").draft, {
  name: "İş emri", stylesheet, sample: data, compile: {}, texts: (await import("@handijitcom/doc-template")).DOC_TEMPLATE_TEXTS,
});
if (check.error !== null || typeof TemplateEditor !== "function" || !(new TemplateError("too-large", "x", { partial: null, offset: 0, line: 1, column: 1, subject: null }) instanceof Error))
  throw new Error("ESM: the react entry is broken");
console.log("@handijitcom/doc-template and its /sqlite, /react entries: ESM OK");
JS

cat > cjs.cjs <<'JS'
const { DatabaseSync } = require("node:sqlite");
const { renderTemplate } = require("@handijitcom/doc-template");
const { migrateDocTemplateSchema, docTemplateSchemaVersion } = require("@handijitcom/doc-template/sqlite");
const { DOC_TEMPLATE_EDITOR_TEXTS } = require("@handijitcom/doc-template/react");
const { migrateDataTables } = require("@handijitcom/data/sqlite");

if (renderTemplate("{{a | upper}}", { a: "iğdır" }, { mode: "text" }).output !== "İĞDIR")
  throw new Error("CJS: the pure entry is broken");
const db = new DatabaseSync(":memory:");
migrateDataTables(db);
migrateDocTemplateSchema(db);
if (docTemplateSchemaVersion(db) !== 2) throw new Error("CJS: the sqlite entry is broken");
if (DOC_TEMPLATE_EDITOR_TEXTS.publish !== "Yayımla") throw new Error("CJS: the react entry is broken");
console.log("@handijitcom/doc-template and its /sqlite, /react entries: CJS OK");
JS

node esm.mjs
node cjs.cjs
