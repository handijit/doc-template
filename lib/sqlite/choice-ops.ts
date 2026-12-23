import type {
  DocumentChoice,
  DocumentChoices,
} from "@handijitcom/doc-template";

import type { Outputs } from "./outputs";

/** The channels of Ayarlar's document choices; `save` is a write. */
const DOCUMENT_CHOICE_CHANNELS = Object.freeze({
  get: "core.document.choices",
  save: "core.document.choices.save",
} as const);

/** What the settings screen shows. */
type DocumentChoicesAnswer = {
  readonly choices: DocumentChoices;
  /** The choices at least one of the program's documents offers, in the screen's order. */
  readonly offered: readonly DocumentChoice[];
};

/**
 * The work of the two channels, for the engine to put in its own operation table, which answers and
 * refuses as its other operations do and makes a save one step to undo.
 */
const documentChoiceOps = (
  outputs: Outputs
): {
  readonly get: () => DocumentChoicesAnswer;
  readonly save: (input: unknown) => DocumentChoicesAnswer;
} => {
  const answer = (choices: DocumentChoices): DocumentChoicesAnswer => ({
    choices,
    offered: outputs.choices.offered(),
  });
  return {
    get: () => answer(outputs.choices.get()),
    save: (input) => answer(outputs.choices.save(input)),
  };
};

export type { DocumentChoicesAnswer };
export { DOCUMENT_CHOICE_CHANNELS, documentChoiceOps };
