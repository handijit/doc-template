import {
  COMMON_COLUMNS_SQL,
  migrateModule,
  moduleSchemaVersion,
  SEARCH_COLUMN_SQL,
} from "@handijitcom/data/sqlite";
import type { SqlConnection, Transaction } from "@handijitcom/data/sqlite";

import { DOC_TEMPLATE_TABLES } from "./tables";

/**
 * Version 1 of the template store's tables (data contract 1.1; declared in
 * `DOC_TEMPLATE_TABLES`).
 *
 * - `doctemplate_template` is a main table: a UUIDv7 `id`, `version`, ISO 8601 `created_at`
 *   and `updated_at`, `deleted_at`. Its key is unique among live templates. The draft is its
 *   own columns (the source, the CSS, the layout, the required fields and their values, the
 *   institution's own text, as JSON), merged field by field in a sync. What is in print is not stored on it: it is the template's latest
 *   revision, so publishing never moves the template's `version`.
 * - `doctemplate_revision` is only ever added to: one row per publication, numbered from 1 per
 *   template. `revision_key` (`<template id>:<number>`) is unique and declared a business key.
 */
const DOC_TEMPLATE_SCHEMA_V1_SQL = `
CREATE TABLE doctemplate_template (
  ${COMMON_COLUMNS_SQL},
  key TEXT NOT NULL CHECK (length(key) BETWEEN 1 AND 80),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 40),
  builtin INTEGER NOT NULL DEFAULT 0 CHECK (builtin IN (0, 1)),
  draft_source TEXT NOT NULL,
  draft_css TEXT NOT NULL DEFAULT '',
  draft_layout TEXT NOT NULL,
  draft_required TEXT NOT NULL DEFAULT '[]',
  draft_values TEXT NOT NULL DEFAULT '{}',
  ${SEARCH_COLUMN_SQL}
);
CREATE UNIQUE INDEX doctemplate_template_key_idx ON doctemplate_template (key)
  WHERE deleted_at IS NULL;
CREATE INDEX doctemplate_template_kind_idx ON doctemplate_template (kind, name)
  WHERE deleted_at IS NULL;

CREATE TABLE doctemplate_revision (
  ${COMMON_COLUMNS_SQL},
  template_id TEXT NOT NULL REFERENCES doctemplate_template (id),
  revision_no INTEGER NOT NULL CHECK (revision_no >= 1),
  revision_key TEXT NOT NULL,
  source TEXT NOT NULL,
  css TEXT NOT NULL DEFAULT '',
  layout TEXT NOT NULL,
  required TEXT NOT NULL DEFAULT '[]',
  field_values TEXT NOT NULL DEFAULT '{}',
  note TEXT,
  published_by TEXT
);
CREATE UNIQUE INDEX doctemplate_revision_key_idx ON doctemplate_revision (revision_key)
  WHERE deleted_at IS NULL;
CREATE INDEX doctemplate_revision_template_idx
  ON doctemplate_revision (template_id, revision_no);
`;

/**
 * Version 2: final documents kept as they were first printed (ORTAK §15), only added to.
 *
 * - `doctemplate_print`: one row per document (`print_key`), its data, its letterhead and the
 *   revision of every layout. A disposal (`purgePrints`) and the removal of the sample data are
 *   the only deletions.
 * - `doctemplate_logo`: the letterhead's logo, once per image.
 */
const DOC_TEMPLATE_SCHEMA_V2_SQL = `
CREATE TABLE doctemplate_logo (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  image TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE doctemplate_print (
  ${COMMON_COLUMNS_SQL},
  print_key TEXT NOT NULL,
  output TEXT NOT NULL,
  record_id TEXT NOT NULL,
  document TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL,
  revisions TEXT NOT NULL,
  logo_hash TEXT REFERENCES doctemplate_logo (hash)
);
CREATE UNIQUE INDEX doctemplate_print_key_idx ON doctemplate_print (print_key)
  WHERE deleted_at IS NULL;
CREATE INDEX doctemplate_print_record_idx ON doctemplate_print (record_id);
`;

/**
 * Version 3: `doctemplate_choice`, what the company switches on its documents (ORTAK §15), one row
 * (`choice_key` `company`) with the choices as JSON.
 */
const DOC_TEMPLATE_SCHEMA_V3_SQL = `
CREATE TABLE doctemplate_choice (
  ${COMMON_COLUMNS_SQL},
  choice_key TEXT NOT NULL,
  choices TEXT NOT NULL
);
CREATE UNIQUE INDEX doctemplate_choice_key_idx ON doctemplate_choice (choice_key)
  WHERE deleted_at IS NULL;
`;

/**
 * Version 4: a kept document keeps its look (ORTAK §15). `doctemplate_look` holds each stylesheet with
 * its page rules once and `doctemplate_font` each font file those name; a document kept before has none (`look_hash` null) and prints with the file's
 * first look (`createOutputs`' `firstLook`, else the one the program had when it came to this version).
 */
const DOC_TEMPLATE_SCHEMA_V4_SQL = `
CREATE TABLE doctemplate_font (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  source TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE doctemplate_look (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  stylesheet TEXT NOT NULL,
  page_rules TEXT NOT NULL,
  created_at TEXT NOT NULL
);
ALTER TABLE doctemplate_print ADD COLUMN look_hash TEXT REFERENCES doctemplate_look (hash);
`;

/** The steps, in order: step `n` takes the tables from version `n - 1` to `n`. */
const DOC_TEMPLATE_SCHEMA_STEPS: readonly string[] = [
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_V2_SQL,
  DOC_TEMPLATE_SCHEMA_V3_SQL,
  DOC_TEMPLATE_SCHEMA_V4_SQL,
];

/** The version this package's store expects. */
const DOC_TEMPLATE_SCHEMA_VERSION = DOC_TEMPLATE_SCHEMA_STEPS.length;

/** Options of `migrateDocTemplateSchema`. */
type MigrateDocTemplateOptions = {
  /** The host's transaction helper; default savepoints, which nest in the host's transaction. */
  transaction?: Transaction;
};

/**
 * Brings the template store's tables to `DOC_TEMPLATE_SCHEMA_VERSION` with `@handijitcom/data`'s
 * module migration (`migrateModule`, version in `doctemplate_schema`), inside one transaction.
 * Idempotent. Call it from a step of the host's migration chain after `migrateDataTables`. A
 * database newer than this package throws data's `SchemaTooNewError` instead of being changed.
 */
const migrateDocTemplateSchema = (
  db: SqlConnection,
  { transaction }: MigrateDocTemplateOptions = {}
): { from: number; to: number } =>
  migrateModule(db, {
    name: "doctemplate",
    steps: DOC_TEMPLATE_SCHEMA_STEPS,
    ...(transaction === undefined ? {} : { transaction }),
  });

/** The version of the template store's tables in `db` (0: none). Reads only. */
const docTemplateSchemaVersion = (db: SqlConnection): number =>
  moduleSchemaVersion(db, "doctemplate");

/**
 * The module as an engine's migration chain takes it (`@handijitcom/engine-kit`'s
 * `defineEngineModule`, ORTAK §8): every engine declares it from here, so its name, layer, tables
 * and steps never drift between engines. It references no other module's tables (`after` is
 * empty).
 */
const DOC_TEMPLATE_MODULE = Object.freeze({
  name: "doctemplate",
  layer: "infrastructure",
  tables: Object.freeze(Object.values(DOC_TEMPLATE_TABLES)),
  steps: DOC_TEMPLATE_SCHEMA_STEPS,
  after: Object.freeze([]),
} as const);

export {
  DOC_TEMPLATE_MODULE,
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_VERSION,
  docTemplateSchemaVersion,
  migrateDocTemplateSchema,
};
export type { MigrateDocTemplateOptions };
