// The SQLite entry: the template store's tables (`doctemplate_template`, `doctemplate_revision`),
// their one-step migration and the store over @handijitcom/data. It runs where the company file
// is open (the data process, or Node in a test) and reaches the pure entry by its published
// name. This file holds no logic; the list below IS the public contract.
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
} from "./sqlite/store";
import { DOC_TEMPLATE_TABLES } from "./sqlite/tables";

export {
  DOC_TEMPLATE_MODULE,
  createDocTemplateStore,
  DOC_TEMPLATE_SCHEMA_V1_SQL,
  DOC_TEMPLATE_SCHEMA_VERSION,
  DOC_TEMPLATE_TABLES,
  docTemplateSchemaVersion,
  migrateDocTemplateSchema,
};
export type {
  DocTemplateStore,
  DocTemplateStoreOptions,
  MigrateDocTemplateOptions,
  Publication,
};
