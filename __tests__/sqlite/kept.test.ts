// The guard of documents already printed (ORTAK section 15). A kept document is drawn again from its
// data and its template's revision by today's code, so a change of a format, a chart, the letterhead or
// the footer would change paper that is already out. The fixtures are data files of published versions
// with the bodies those versions printed (`scripts/kept-fixture.cjs`): every later version prints the
// same, byte for byte. When a test here falls, the change belongs behind something a document printed
// before does not have (a new format, a new field, a new partial), never in these fixtures.
import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, test } from "vitest";

import { BUILTIN_FILTER_NAMES } from "../../lib/index";
import type { TemplateDefinition } from "../../lib/index";
import { createOutputs } from "../../lib/sqlite";
import type { OutputItem } from "../../lib/sqlite";
import { setup } from "../support/store";

type Kept = {
  readonly version: string;
  readonly layouts: Record<string, Record<string, TemplateDefinition>>;
  readonly tables: Record<string, Record<string, string | number | null>[]>;
  readonly printed: { readonly items: OutputItem[]; readonly body: string }[];
};

const folder = new URL("../fixtures/", import.meta.url);
const fixtures = readdirSync(folder).map(
  (file) => JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Kept
);

/** The file of that version, opened by this one. */
const opened = ({ layouts, tables }: Kept) => {
  const { db, data, store } = setup();
  for (const [table, rows] of Object.entries(tables))
    for (const row of rows)
      db.prepare(
        `INSERT INTO ${table} (${Object.keys(row).join(", ")})
         VALUES (${Object.keys(row)
           .map(() => "?")
           .join(", ")})`
      ).run(...Object.values(row));
  const outputs = createOutputs({
    data,
    store,
    company: () => ({ name: "Bugünkü ad" }),
    stylesheet: "",
  });
  for (const [code, papers] of Object.entries(layouts))
    outputs.register({
      code,
      layouts: papers,
      data: () => {
        throw new Error("a kept document asks for nothing");
      },
      frozen: () => true,
    });
  outputs.install();
  return outputs;
};

describe.each(fixtures)("a document kept by $version", (kept) => {
  const outputs = opened(kept);

  test.each(
    kept.printed.map(
      ({ items, body }) =>
        [
          items
            .map(({ output, layout = "", record }) =>
              [output, layout, record].join(" ")
            )
            .join(" + "),
          items,
          body,
        ] as const
    )
  )("prints the same body today: %s", (_, items, body) => {
    const { html } =
      items.length === 1
        ? outputs.render(items[0] as OutputItem)
        : outputs.merge(items);
    expect(html.slice(html.indexOf("<body"))).toBe(body);
  });
});

test("the fixtures use every format and both company partials", () => {
  const sources = fixtures.flatMap(({ layouts }) =>
    Object.values(layouts).flatMap((papers) =>
      Object.values(papers).map(({ source }) => source)
    )
  );
  const text = sources.join("\n");
  // A new format needs a fixture of the first version that prints it.
  expect(
    BUILTIN_FILTER_NAMES.filter(
      (name) => !new RegExp(`\\| ${name}\\b`).test(text)
    )
  ).toEqual([]);
  for (const partial of ["letterhead", "footer"])
    expect(text).toContain(`{{> ${partial}}}`);
});
