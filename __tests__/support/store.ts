import { DatabaseSync } from "node:sqlite";

import { createDataContext, migrateDataTables } from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";

import { DocTemplateStoreError } from "../../lib/index";
import type { TemplateDefinition } from "../../lib/index";
import {
  createDocTemplateStore,
  migrateDocTemplateSchema,
} from "../../lib/sqlite";
import type { DocTemplateStoreOptions } from "../../lib/sqlite";

/** 14 November 2026, 10:00 in Istanbul. */
const NOW = Date.parse("2026-11-14T07:00:00.000Z");

/** A fresh database with data's tables and the template store's. */
const openDb = (path = ":memory:"): DatabaseSync => {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  migrateDataTables(db);
  migrateDocTemplateSchema(db);
  return db;
};

/** The store over a fresh database, a clock at `start` (each write 1 ms later), signed in as `ayse`. */
const setup = (
  options: DocTemplateStoreOptions = {},
  {
    path = ":memory:",
    start = NOW,
    actor = "ayse",
  }: { path?: string; start?: number; actor?: string | null } = {}
) => {
  const db = openDb(path);
  let now = start;
  const data: DataContext = createDataContext(db, {
    now: () => (now += 1),
    actor: () => actor,
  });
  return { db, data, store: createDocTemplateStore(data, options) };
};

// The fields at fault as a record by field (the error's `fields` is data's `FieldIssue` list),
// the error itself still the prototype: its class, code, reason and message read through.
const withFieldRecord = <E>(error: E): E =>
  error instanceof DocTemplateStoreError
    ? (Object.assign(Object.create(error) as object, {
        fields: Object.fromEntries(
          error.fields.map(({ field, message }) => [field, message])
        ),
      }) as E)
    : error;

/** The refusal `work` throws. */
const refusal = <E = Error & { code: string }>(work: () => unknown): E => {
  try {
    work();
  } catch (error) {
    return withFieldRecord(error as E);
  }
  throw new Error("nothing was refused");
};

/** A consent form's skeleton: the institution's own text is a required field. */
const CONSENT: TemplateDefinition = {
  key: "privacy.consent",
  name: "Aydınlatma ve açık rıza",
  kind: "letter",
  source:
    '{{> letterhead}}<h1>Aydınlatma metni</h1><p class="hd-text">{{kurum_metni}}</p><p>{{kisi.ad}}</p>',
  required: [{ field: "kurum_metni", label: "Kurumunuzun metni" }],
};

/** A completion certificate with its verification code and QR. */
const CERTIFICATE: TemplateDefinition = {
  key: "assessment.certificate",
  name: "Kur tamamlama belgesi",
  kind: "certificate",
  paper: "A4-landscape",
  source:
    '<h1>{{kisi.ad}}</h1><p>{{kur}}</p><p>Doğrulama: {{kod | verification}}</p><img class="hd-code" src="{{kod | qr}}" alt="">',
};

/** A student card on CR80. */
const CARD: TemplateDefinition = {
  key: "people.card",
  name: "Öğrenci kartı",
  kind: "card",
  paper: "card-cr80",
  source:
    '<div class="hd-card"><div class="hd-card__body"><div class="hd-card__name">{{ad}}</div>{{no}}</div><img class="hd-card__code" src="{{no | qr}}" alt=""></div>',
};

export { CARD, CERTIFICATE, CONSENT, NOW, openDb, refusal, setup };
