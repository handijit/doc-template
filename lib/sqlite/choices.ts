import type { Row } from "@handijitcom/data";
import { createStore } from "@handijitcom/data/sqlite";
import type { DataContext } from "@handijitcom/data/sqlite";
import type { DocumentChoices } from "@handijitcom/doc-template";

import { DOC_TEMPLATE_TABLES } from "./tables";

/** The one row of the company's choices. */
const COMPANY_KEY = "company";

/** Only what the company chose: a document's own rules settle the rest. */
type Chosen = Readonly<Partial<DocumentChoices>>;

/** The company's document choices in the data file: they go with its backup. */
type ChoiceStore = {
  readonly get: () => Chosen;
  readonly save: (chosen: Chosen) => void;
};

/** The company's document choices (`doctemplate_choice`); none until it saves some. */
const createChoiceStore = (data: DataContext): ChoiceStore => {
  const rows = createStore<Row>(data, DOC_TEMPLATE_TABLES.choice);
  const find = (): Row | undefined =>
    data.db
      .prepare(
        "SELECT * FROM doctemplate_choice WHERE choice_key = ? AND deleted_at IS NULL"
      )
      .get(COMPANY_KEY) as Row | undefined;
  return {
    get: () => {
      const row = find();
      return row === undefined
        ? {}
        : (JSON.parse(row.choices as string) as Chosen);
    },
    save: (chosen) =>
      data.transaction(() => {
        const row = find();
        if (row === undefined)
          rows.insert({ choice_key: COMPANY_KEY, choices: chosen });
        else
          rows.update(row.id as string, row.version as number, {
            choices: chosen,
          });
      }),
  };
};

export type { ChoiceStore, Chosen };
export { createChoiceStore };
