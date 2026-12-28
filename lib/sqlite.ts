// The SQLite entry: the template store's tables (`doctemplate_*`), their migration, the store over
// @handijitcom/data and a program's printed outputs, final ones kept as first printed. It runs where the company file
// is open (the data process, or Node in a test) and reaches the pure entry by its published
// name. This file holds no logic; the list below IS the public contract.
import {
  DOCUMENT_CHOICE_CHANNELS,
  documentChoiceOps,
} from "./sqlite/choice-ops";
import type { DocumentChoicesAnswer } from "./sqlite/choice-ops";
import { createOutputs } from "./sqlite/outputs";
import type {
  AskedOutput,
  OutputFile,
  OutputItem,
  OutputName,
  OutputProvider,
  Outputs,
  OutputSheets,
  OutputsOptions,
  PrintedOutput,
  PrintoutOptions,
  WholeDocument,
} from "./sqlite/outputs";
import { purgePrints } from "./sqlite/prints";
import {
  DOC_TEMPLATE_MODULE,
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_VERSION,
  docTemplateSchemaVersion,
  migrateDocTemplateSchema,
} from "./sqlite/schema";
import type { MigrateDocTemplateOptions } from "./sqlite/schema";
import { createDocTemplateStore } from "./sqlite/store";
import type {
  DocTemplateStore,
  DocTemplateStoreOptions,
  Publication,
  RevisionPage,
} from "./sqlite/store";
import { DOC_TEMPLATE_TABLES } from "./sqlite/tables";

export {
  DOC_TEMPLATE_MODULE,
  createDocTemplateStore,
  createOutputs,
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_VERSION,
  DOC_TEMPLATE_TABLES,
  docTemplateSchemaVersion,
  DOCUMENT_CHOICE_CHANNELS,
  documentChoiceOps,
  migrateDocTemplateSchema,
  purgePrints,
};
export type {
  AskedOutput,
  DocTemplateStore,
  DocTemplateStoreOptions,
  DocumentChoicesAnswer,
  MigrateDocTemplateOptions,
  OutputFile,
  OutputItem,
  OutputName,
  OutputProvider,
  Outputs,
  OutputSheets,
  OutputsOptions,
  PrintedOutput,
  Publication,
  RevisionPage,
  PrintoutOptions,
  WholeDocument,
};
