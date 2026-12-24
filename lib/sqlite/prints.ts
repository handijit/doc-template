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

import type { DocumentLook } from "@handijitcom/doc-template";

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
  /** How it looks; `undefined` in a file no look was kept in yet. */
  readonly look: DocumentLook | undefined;
};

/** The kept documents of a file (`createPrints`). */
type Prints = {
  readonly find: (name: PrintName) => KeptPrint | undefined;
  /** Keeps a document as it is now; read back, so its first printout is what a reprint gives. */
  readonly keep: (
    name: PrintName,
    print: KeptPrint & { readonly look: DocumentLook }
  ) => KeptPrint;
  /** Keeps this look for the documents kept without one, when the file has no look yet. */
  readonly keepFirstLook: (look: () => DocumentLook) => void;
};

/** Whether a value is an object of fields (not a list). */
const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A font a stylesheet carries, and one it names by its digest. */
const FONT_DATA = /url\("(data:font\/[^"]+)"\)/g;
const FONT_NAME = /url\("font:([0-9a-f]{64})"\)/g;

const keyOf = ({ output, record, document }: PrintName): string =>
  `${output}:${record}:${document}`;

/** Final documents as they were first printed (`doctemplate_print`, `doctemplate_logo`, `doctemplate_look`, `doctemplate_font`). */
const createPrints = (data: DataContext): Prints => {
  const prints = createStore<Row>(data, DOC_TEMPLATE_TABLES.print);

  /** A content's digest, its row written the first time it is seen. */
  const keepContent = (
    table: (typeof DOC_TEMPLATE_TABLES)["font" | "logo" | "look"],
    hash: string,
    content: Readonly<Record<string, string>>
  ): string => {
    const known = data.db
      .prepare(`SELECT 1 AS found FROM ${table.name} WHERE hash = ?`)
      .get(hash);
    if (known !== undefined) return hash;
    const at = data.now();
    data.beforeWrite({
      table,
      op: "insert",
      row: { hash, ...content, created_at: at },
      previous: null,
    });
    const columns = Object.keys(content);
    data.db
      .prepare(
        `INSERT INTO ${table.name} (hash, ${columns.join(", ")}, created_at)
         VALUES (?, ${columns.map(() => "?").join(", ")}, ?)`
      )
      .run(hash, ...Object.values(content), at);
    // The entry carries the row to a sync; the content itself is in the table only.
    data.journal.append({
      table: table.name,
      rowId: hash,
      op: "insert",
      version: null,
      changes: { created_at: [null, at] },
      at,
    });
    return hash;
  };

  const keepLogo = (image: string): string =>
    keepContent(DOC_TEMPLATE_TABLES.logo, sha256Hex(image), { image });

  const keepLook = ({ stylesheet, pageRules }: DocumentLook): string => {
    const rules = JSON.stringify(pageRules);
    // The fonts are the stylesheet's weight and outlive its versions: each file is there once.
    const named = stylesheet.replace(
      FONT_DATA,
      (_, source: string) =>
        `url("font:${keepContent(DOC_TEMPLATE_TABLES.font, sha256Hex(source), { source })}")`
    );
    return keepContent(
      DOC_TEMPLATE_TABLES.look,
      sha256Hex(`${rules}\n${named}`),
      { stylesheet: named, page_rules: rules }
    );
  };

  const withFonts = (stylesheet: string): string =>
    stylesheet.replace(FONT_NAME, (_, hash: string) => {
      const { source } = data.db
        .prepare("SELECT source FROM doctemplate_font WHERE hash = ?")
        .get(hash) as { source: string };
      return `url("${source}")`;
    });

  const keepFirstLook = (look: () => DocumentLook): void => {
    const { waiting } = data.db
      .prepare(
        `SELECT EXISTS (SELECT 1 FROM doctemplate_print WHERE look_hash IS NULL)
            AND NOT EXISTS (SELECT 1 FROM doctemplate_look) AS waiting`
      )
      .get() as { waiting: number };
    if (waiting === 1) data.transaction(() => keepLook(look()));
  };

  /** Whether the record is sample data, whichever table holds it. */
  const isSampleRecord = (record: string): boolean =>
    Object.keys(countSamples(data.db)).some((table) =>
      isSample(data.db, table, record)
    );

  const find = (name: PrintName): KeptPrint | undefined => {
    const row = data.db
      .prepare(
        `SELECT p.data, p.revisions, l.image, k.stylesheet, k.page_rules
           FROM doctemplate_print p
           LEFT JOIN doctemplate_logo l ON l.hash = p.logo_hash
           LEFT JOIN doctemplate_look k ON k.hash = coalesce(p.look_hash,
             (SELECT hash FROM doctemplate_look ORDER BY created_at, rowid LIMIT 1))
          WHERE p.print_key = ? AND p.deleted_at IS NULL`
      )
      .get(keyOf(name)) as
      | {
          data: string;
          revisions: string;
          image: string | null;
          stylesheet: string | null;
          page_rules: string | null;
        }
      | undefined;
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
      look:
        row.stylesheet === null
          ? undefined
          : {
              stylesheet: withFonts(row.stylesheet),
              pageRules: JSON.parse(row.page_rules as string) as Record<
                string,
                string
              >,
            },
    };
  };

  const keep: Prints["keep"] = (name, print) => {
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
      look_hash: keepLook(print.look),
    });
    // A sample record's document goes with the sample data.
    if (isSampleRecord(name.record))
      markSample(data, DOC_TEMPLATE_TABLES.print.name, [row.id as string]);
    return find(name) as KeptPrint;
  };

  return { find, keep, keepFirstLook };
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
