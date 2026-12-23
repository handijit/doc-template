import { DOC_CLASSES } from "@handijitcom/document-theme";

// What the company switches on its documents (ORTAK §15): ready choices, never a template of its
// own. A final document keeps them with its data, so a later change never reaches it.

/** What a company may leave out of its documents. */
const DOCUMENT_CHOICES = [
  "logo",
  "phone",
  "signs",
  "vat",
  "photos",
  "note",
] as const;

/**
 * - `logo`, `phone`: the company's own, in the letterhead and the footer.
 * - `signs`: the signature boxes (the theme's `hd-signs`).
 * - `vat`: the VAT cells of the line table (`hd-vat`); the totals keep the VAT.
 * - `photos`: the record's photos (`hd-photos`).
 * - `note`: the company's own words above the footer.
 */
type DocumentChoice = (typeof DOCUMENT_CHOICES)[number];

/** The company's choices. */
type DocumentChoices = {
  readonly logo: boolean;
  readonly phone: boolean;
  readonly signs: boolean;
  readonly vat: boolean;
  readonly photos: boolean;
  /** Empty: no note. */
  readonly note: string;
};

/**
 * What a document says of one choice:
 * - `on`, `off`: the company chooses; until it does, printed or left out.
 * - `always`: printed whatever the company chose (what the law wants on it).
 * - `never`: not printed (a note under a consent form).
 */
type DocumentChoiceRule = "on" | "off" | "always" | "never";

/** A document's rules, one line per choice. */
type DocumentChoiceRules = Readonly<
  Partial<Record<DocumentChoice, DocumentChoiceRule>>
>;

/**
 * Where a document says nothing: the logo, the phone and the note are the company's to choose; its
 * signature boxes, VAT and photos stay, so an engine that forgets one never drops what the law wants.
 */
const DEFAULT_DOCUMENT_CHOICE_RULES: Readonly<
  Record<DocumentChoice, DocumentChoiceRule>
> = Object.freeze({
  logo: "on",
  phone: "on",
  signs: "always",
  vat: "always",
  photos: "always",
  note: "on",
});

const ruleOf = (
  rules: DocumentChoiceRules,
  choice: DocumentChoice
): DocumentChoiceRule => rules[choice] ?? DEFAULT_DOCUMENT_CHOICE_RULES[choice];

/** Whether the company may choose it for the document. */
const isOffered = (
  rules: DocumentChoiceRules,
  choice: DocumentChoice
): boolean => ["on", "off"].includes(ruleOf(rules, choice));

/** What a template writes where a choice shows; the rest stand in the letterhead and the footer. */
const PARTS = {
  signs: DOC_CLASSES.signs,
  vat: DOC_CLASSES.vat,
  photos: DOC_CLASSES.photos,
} as const;

/**
 * A document's rules as its templates bear them out: what none of them prints is not offered,
 * whatever the rules say, so the settings screen never shows a switch that changes nothing.
 */
const rulesInUse = (
  rules: DocumentChoiceRules,
  sources: readonly string[]
): DocumentChoiceRules => ({
  ...rules,
  ...Object.fromEntries(
    Object.entries(PARTS)
      .filter(([, part]) => !sources.some((source) => source.includes(part)))
      .map(([choice]) => [choice, "never"])
  ),
});

/** The longest note, in characters: a few lines under a document. */
const DOCUMENT_NOTE_LENGTH = 400;

/** The field of a document's data that holds what was chosen for it. */
const CHOICES_FIELD = "documentChoices";

type Data = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Data =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The classes that hide what a document's data says is left out; none for a document without choices. */
const choiceClasses = (data: Data): string => {
  const chosen = data[CHOICES_FIELD];
  if (!isRecord(chosen)) return "";
  return [
    chosen.signs === false ? DOC_CLASSES.withoutSigns : "",
    chosen.vat === false ? DOC_CLASSES.withoutVat : "",
    chosen.photos === false ? DOC_CLASSES.withoutPhotos : "",
  ]
    .filter((name) => name !== "")
    .join(" ");
};

/**
 * A document's data under the company's choices: the logo and the phone go from its `company`, the
 * rest is written down for the page (`CHOICES_FIELD`). `chosen` has only what the company chose;
 * the document's own rules settle the rest, and what it always prints.
 */
const applyChoices = (
  data: Data,
  chosen: Partial<DocumentChoices>,
  rules: DocumentChoiceRules = {}
): Data => {
  const isPrinted = (choice: Exclude<DocumentChoice, "note">): boolean => {
    const rule = ruleOf(rules, choice);
    return isOffered(rules, choice)
      ? (chosen[choice] ?? rule === "on")
      : rule === "always";
  };
  const { company } = data;
  return {
    ...data,
    ...(isRecord(company)
      ? {
          company: {
            ...company,
            ...(isPrinted("logo") ? {} : { logo: null }),
            ...(isPrinted("phone") ? {} : { phone: null }),
          },
        }
      : {}),
    [CHOICES_FIELD]: {
      signs: isPrinted("signs"),
      vat: isPrinted("vat"),
      photos: isPrinted("photos"),
      note: isOffered(rules, "note") ? (chosen.note ?? "") : "",
    },
  };
};

/** The choices as the settings screen shows them, over the documents of a program. */
const shownChoices = (
  chosen: Partial<DocumentChoices>,
  documents: readonly DocumentChoiceRules[]
): DocumentChoices => {
  const shown = (choice: Exclude<DocumentChoice, "note">): boolean =>
    chosen[choice] ?? documents.some((rules) => ruleOf(rules, choice) === "on");
  return {
    logo: shown("logo"),
    phone: shown("phone"),
    signs: shown("signs"),
    vat: shown("vat"),
    photos: shown("photos"),
    note: chosen.note ?? "",
  };
};

export type {
  DocumentChoice,
  DocumentChoiceRule,
  DocumentChoiceRules,
  DocumentChoices,
};
export {
  applyChoices,
  CHOICES_FIELD,
  choiceClasses,
  DEFAULT_DOCUMENT_CHOICE_RULES,
  DOCUMENT_CHOICES,
  DOCUMENT_NOTE_LENGTH,
  isOffered,
  rulesInUse,
  shownChoices,
};
