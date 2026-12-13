import { DatabaseSync } from "node:sqlite";

import {
  migrateDataTables,
  migrateModule,
  moduleSchemaVersion,
} from "@handijitcom/data/sqlite";
import { describe, expect, test } from "vitest";

import {
  DOC_TEMPLATE_MODULE,
  DOC_TEMPLATE_SCHEMA_VERSION,
  DOC_TEMPLATE_TABLES,
} from "../../lib/sqlite";

describe("DOC_TEMPLATE_MODULE", () => {
  test("should declare the module an engine's migration chain takes, frozen", () => {
    expect(DOC_TEMPLATE_MODULE.name).toBe("doctemplate");
    expect(DOC_TEMPLATE_MODULE.layer).toBe("infrastructure");
    expect(DOC_TEMPLATE_MODULE.after).toEqual([]);
    expect(DOC_TEMPLATE_MODULE.tables).toEqual(
      Object.values(DOC_TEMPLATE_TABLES)
    );
    expect(DOC_TEMPLATE_MODULE.steps).toHaveLength(DOC_TEMPLATE_SCHEMA_VERSION);
    expect(
      DOC_TEMPLATE_MODULE.tables.every(
        (table) => table.prefix === "doctemplate_"
      )
    ).toBe(true);
    for (const part of [
      DOC_TEMPLATE_MODULE,
      DOC_TEMPLATE_MODULE.tables,
      DOC_TEMPLATE_MODULE.after,
    ])
      expect(Object.isFrozen(part)).toBe(true);
  });

  test("should bring a new file to the package's version with its steps", () => {
    const db = new DatabaseSync(":memory:");
    migrateDataTables(db);
    expect(
      migrateModule(db, {
        name: DOC_TEMPLATE_MODULE.name,
        steps: DOC_TEMPLATE_MODULE.steps,
      })
    ).toEqual({ from: 0, to: DOC_TEMPLATE_SCHEMA_VERSION });
    expect(moduleSchemaVersion(db, "doctemplate")).toBe(
      DOC_TEMPLATE_SCHEMA_VERSION
    );
    db.close();
  });
});
