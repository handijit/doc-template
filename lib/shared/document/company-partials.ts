import {
  DOC_CLASSES,
  renderFooter,
  renderLetterhead,
} from "@handijitcom/document-theme";
import type { DocumentCompany } from "@handijitcom/document-theme";
import { formatIban } from "@handijitcom/tr";

import { CHOICES_FIELD } from "./choices";
import { escapeHtml } from "../escape/escape-html";
import type { FieldPath } from "../language/ast";
import { parsePath } from "../language/expression";
import { isContainer, NOT_FOUND } from "../language/resolve";

/** The name of the built-in letterhead partial: `{{> letterhead}}`. */
const LETTERHEAD_PARTIAL = "letterhead";

/** The name of the built-in footer partial: `{{> footer}}`. */
const FOOTER_PARTIAL = "footer";

/** The name of the built-in payment partial: `{{> payment}}`. */
const PAYMENT_PARTIAL = "payment";

/** A bank account a customer may pay into, as the company shows it on its documents. */
type CompanyBankAccount = {
  readonly bank: string;
  /** With or without its spaces; printed in groups of four, never broken over two lines. */
  readonly iban: string;
  /** Whose account it is; blank: the company's legal name, else its name. */
  readonly holder?: string | null;
};

/** The company at a document's head, with the accounts `{{> payment}}` prints. */
type PaidCompany = DocumentCompany & {
  readonly bankAccounts?: readonly CompanyBankAccount[] | null;
};

/** What a built-in partial wrote, or the field it lacked. */
type CompanyPartialOutput = { output: string; missing: string | null };

/**
 * A partial drawn by `@handijitcom/document-theme` from the data's `company` (and `document`):
 * the fields it reads, for `CompiledTemplate.fields`, and how it renders. `render` throws a
 * `TypeError` for a value the theme refuses (a logo that is not a `data:image` URL).
 */
type CompanyPartial = {
  readonly fields: readonly string[];
  readonly render: (read: (path: FieldPath) => unknown) => CompanyPartialOutput;
};

// The company fields the theme prints (only the user's company, from `data_company`).
const COMPANY_KEYS = [
  "name",
  "legalName",
  "address",
  "taxOffice",
  "taxNumber",
  "mersisNumber",
  "phone",
  "email",
  "website",
  "logo",
] as const;

const path = (text: string): FieldPath => parsePath(text) as FieldPath;
const COMPANY = path("company");
const ACCOUNTS = path("company.bankAccounts");
const DOCUMENT = path("document");
const CHOICES = path(CHOICES_FIELD);

/** The value at a path, `undefined` for none. */
const valueAt = (read: (at: FieldPath) => unknown, at: FieldPath): unknown => {
  const value = read(at);
  return value === NOT_FOUND ? undefined : value;
};

/** The data's company with the theme's fields only, or `null` when it has no name. */
const companyOf = (
  read: (at: FieldPath) => unknown
): DocumentCompany | null => {
  const company = valueAt(read, COMPANY);
  if (company === undefined || company === null) return null;
  if (!isContainer(company) || Array.isArray(company))
    throw new TypeError("company must be an object of the company's fields");
  if (company.name === undefined || company.name === null) return null;
  // The letterhead of a file not set up as a company yet has a blank name.
  if (typeof company.name === "string" && company.name.trim() === "")
    return null;
  const picked: Record<string, unknown> = {};
  for (const key of COMPANY_KEYS)
    if (Object.hasOwn(company, key)) picked[key] = company[key];
  return picked as DocumentCompany;
};

/** The document's own text beside the letterhead (`document.title`, `document.subtitle`). */
const documentText = (
  read: (at: FieldPath) => unknown
): { title?: string; subtitle?: string } => {
  const document = valueAt(read, DOCUMENT);
  if (!isContainer(document) || Array.isArray(document)) return {};
  const text: Record<string, unknown> = {};
  for (const key of ["title", "subtitle"])
    if (document[key] !== undefined && document[key] !== null)
      text[key] = document[key];
  return text as { title?: string; subtitle?: string };
};

/** The company's own note, as its document choices left it in the data (`applyChoices`). */
const noteOf = (read: (at: FieldPath) => unknown): string => {
  const chosen = valueAt(read, CHOICES);
  return isContainer(chosen) && !Array.isArray(chosen)
    ? String(chosen.note)
    : "";
};

const NOTHING: CompanyPartialOutput = { output: "", missing: null };

/** A text of an account, trimmed; empty for none. */
const accountText = (
  account: object,
  key: keyof CompanyBankAccount
): string => {
  const value = (account as Record<string, unknown>)[key];
  if (value === undefined || value === null) return "";
  if (typeof value !== "string")
    throw new TypeError(`company.bankAccounts: ${key} must be a string`);
  return value.trim();
};

/** The accounts a customer may pay into, each in a box: whose it is over its IBAN. */
const renderPayment = (accounts: readonly unknown[], owner: string): string => {
  const span =
    accounts.length === 1 ? DOC_CLASSES.fieldSpan4 : DOC_CLASSES.fieldSpan2;
  const boxes = accounts.map((account) => {
    if (typeof account !== "object" || account === null)
      throw new TypeError("company.bankAccounts must hold objects");
    const iban = accountText(account, "iban");
    const label = [
      accountText(account, "bank"),
      accountText(account, "holder") || owner,
    ].filter((part) => part !== "");
    return `<div class="${DOC_CLASSES.field} ${span}"><span class="${DOC_CLASSES.fieldLabel}">${escapeHtml(label.join(" · "))}</span><span class="${DOC_CLASSES.fieldValue}"><span class="${DOC_CLASSES.monoText}" style="white-space:nowrap">${escapeHtml(formatIban(iban) ?? iban)}</span></span></div>`;
  });
  return `<div class="${DOC_CLASSES.section}">ÖDEME İÇİN</div><div class="${DOC_CLASSES.boxes}">${boxes.join("")}</div>`;
};

const MISSING_NAME: CompanyPartialOutput = {
  output: "",
  missing: "company.name",
};

/**
 * The partials every template knows, drawn by the theme: `{{> letterhead}}` (logo, name and
 * identity lines; `document.title` and `document.subtitle` on the right) and `{{> footer}}`
 * (name, district / city, phone and e-mail); and `{{> payment}}`, the company's bank accounts
 * (`company.bankAccounts`) for a document somebody pays: nothing at all without one. A partial of the program's own by the same name
 * replaces them.
 */
const COMPANY_PARTIALS: Readonly<Record<string, CompanyPartial>> = {
  [LETTERHEAD_PARTIAL]: {
    fields: [
      "company.logo",
      "company.name",
      "company.legalName",
      "company.address",
      "company.taxOffice",
      "company.taxNumber",
      "company.mersisNumber",
      "document.title",
      "document.subtitle",
    ],
    render: (read) => {
      const company = companyOf(read);
      return company === null
        ? MISSING_NAME
        : {
            output: renderLetterhead(company, documentText(read)),
            missing: null,
          };
    },
  },
  [FOOTER_PARTIAL]: {
    fields: [
      "company.name",
      "company.address",
      "company.phone",
      "company.email",
    ],
    render: (read) => {
      const company = companyOf(read);
      return company === null
        ? MISSING_NAME
        : {
            output: renderFooter(company, { note: noteOf(read) }),
            missing: null,
          };
    },
  },
  [PAYMENT_PARTIAL]: {
    fields: ["company.bankAccounts"],
    render: (read) => {
      const accounts = valueAt(read, ACCOUNTS);
      if (accounts === undefined || accounts === null) return NOTHING;
      if (!Array.isArray(accounts))
        throw new TypeError("company.bankAccounts must be a list");
      if (accounts.length === 0) return NOTHING;
      const company = companyOf(read);
      return company === null
        ? MISSING_NAME
        : {
            output: renderPayment(
              accounts,
              company.legalName?.trim() || company.name
            ),
            missing: null,
          };
    },
  },
};

export type {
  CompanyBankAccount,
  CompanyPartial,
  CompanyPartialOutput,
  PaidCompany,
};
export {
  COMPANY_PARTIALS,
  FOOTER_PARTIAL,
  LETTERHEAD_PARTIAL,
  PAYMENT_PARTIAL,
};
