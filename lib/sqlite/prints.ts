import type { Row } from "@handijitcom/data";
import {
  countSamples,
  createStore,
  isSample,
  markSample,
  purgeRecord,
  sha256Hex,
} from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";

import { DOC_TEMPLATE_TABLES } from "./tables";

type Data = Readonly<Record<string, unknown>>;

/** Which document: an output's code, its record and which of the record's documents it is. */
type PrintName = {
  readonly output: string;
  readonly record: string;
  /** `""` when the record has one document of the output. */
  readonly document: string;
};

/** A document as it was first printed. */
type KeptPrint = {
  readonly data: Data;
  /** The template revision of each layout, by paper. */
  readonly revisions: Readonly<Record<string, string>>;
};

/** The kept documents of a file (`createPrints`). */
type Prints = {
  readonly find: (name: PrintName) => KeptPrint | undefined;
  /** Keeps a document as it is now; read back, so its first printout is what a reprint gives. */
  readonly keep: (name: PrintName, print: KeptPrint) => KeptPrint;
};

/** Whether a value is an object of fields (not a list). */
const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const keyOf = ({ output, record, document }: PrintName): string =>
  `${output}:${record}:${document}`;

/** Final documents as they were first printed (`doctemplate_print`, `doctemplate_logo`). */
const createPrints = (data: DataContext): Prints => {
  const prints = createStore<Row>(data, DOC_TEMPLATE_TABLES.print);

  /** The logo's digest, the image kept the first time it is seen. */
  const keepLogo = (image: string): string => {
    const hash = sha256Hex(image);
    const { logo } = DOC_TEMPLATE_TABLES;
    const known = data.db
      .prepare("SELECT 1 AS found FROM doctemplate_logo WHERE hash = ?")
      .get(hash);
    if (known !== undefined) return hash;
    const at = data.now();
    data.beforeWrite({
      table: logo,
      op: "insert",
      row: { hash, image, created_at: at },
      previous: null,
    });
    data.db
      .prepare(
        "INSERT INTO doctemplate_logo (hash, image, created_at) VALUES (?, ?, ?)"
      )
      .run(hash, image, at);
    // The entry carries the row to a sync; the image itself is in the table only.
    data.journal.append({
      table: logo.name,
      rowId: hash,
      op: "insert",
      version: null,
      changes: { created_at: [null, at] },
      at,
    });
    return hash;
  };

  /** Whether the record is sample data, whichever table holds it. */
  const isSampleRecord = (record: string): boolean =>
    Object.keys(countSamples(data.db)).some((table) =>
      isSample(data.db, table, record)
    );

  const find = (name: PrintName): KeptPrint | undefined => {
    const row = data.db
      .prepare(
        `SELECT p.data, p.revisions, l.image FROM doctemplate_print p
           LEFT JOIN doctemplate_logo l ON l.hash = p.logo_hash
          WHERE p.print_key = ? AND p.deleted_at IS NULL`
      )
      .get(keyOf(name)) as
      { data: string; revisions: string; image: string | null } | undefined;
    if (row === undefined) return undefined;
    const kept = JSON.parse(row.data) as Data;
    return {
      data:
        row.image === null
          ? kept
          : {
              ...kept,
              company: { ...(kept.company as Data), logo: row.image },
            },
      revisions: JSON.parse(row.revisions) as Record<string, string>,
    };
  };

  const keep = (name: PrintName, print: KeptPrint): KeptPrint => {
    const { company } = print.data;
    const logo = isRecord(company) ? company.logo : undefined;
    const hasLogo = typeof logo === "string" && logo !== "";
    const row = prints.insert({
      print_key: keyOf(name),
      output: name.output,
      record_id: name.record,
      document: name.document,
      data: hasLogo
        ? { ...print.data, company: { ...(company as Data), logo: null } }
        : print.data,
      revisions: print.revisions,
      logo_hash: hasLogo ? keepLogo(logo) : null,
    });
    // A sample record's document goes with the sample data.
    if (isSampleRecord(name.record))
      markSample(data, DOC_TEMPLATE_TABLES.print.name, [row.id as string]);
    return find(name) as KeptPrint;
  };

  return { find, keep };
};

/**
 * Destroys the kept printouts of the given records (KVKK disposal, ORTAK §7): each row and its
 * values in the journal go, a tombstone stays (`purgeRecord` of `@handijitcom/data`). Call it in
 * the transaction that disposes of the records, with the id of every record whose documents name
 * the person (their invoices, receipts, contracts). A record that stays, anonymised, is kept
 * again as it then stands at its next printout. Answers how many printouts were destroyed.
 */
const purgePrints = (
  data: DataContext,
  records: readonly string[],
  { reason = null }: { reason?: string | null } = {}
): number =>
  data.transaction(() => {
    const table = DOC_TEMPLATE_TABLES.print;
    const rows = [...new Set(records)].flatMap(
      (record) =>
        data.db
          .prepare("SELECT id FROM doctemplate_print WHERE record_id = ?")
          .all(record) as { id: string }[]
    );
    for (const { id } of rows) purgeRecord(data, { table, id, reason });
    return rows.length;
  });

export type { KeptPrint, PrintName };
export { createPrints, isRecord, purgePrints };
