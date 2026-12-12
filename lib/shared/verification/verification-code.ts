// The verification code a certificate or a letter carries (a completion certificate, a
// membership letter): twelve characters a person reads off paper and types into the program's
// "verify" screen. Only capital letters and digits that cannot be mistaken for one another on a
// printed page: no 0 and O, no 1 and I (nor the Turkish İ and ı a keyboard may give). 32
// characters, so each one is five random bits and a code is 60 bits: guessing one that was
// issued is out of reach, and the bytes map onto the alphabet without bias.

/** The characters of a verification code: digits 2–9 and the capital letters but I and O. */
const VERIFICATION_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** The length of a verification code (the data's `CHECK (length(verification_code) = 12)`). */
const VERIFICATION_CODE_LENGTH = 12;

/** Options of `createVerificationCode`. */
type VerificationCodeOptions = {
  /**
   * Fills a byte array with random bytes; default the platform's `crypto.getRandomValues`
   * (Node, Electron's processes, a page and a worker all have it). A test passes its own.
   */
  randomBytes?: (bytes: Uint8Array) => void;
};

const CODE = new RegExp(
  `^[${VERIFICATION_CODE_ALPHABET}]{${String(VERIFICATION_CODE_LENGTH)}}$`
);

/** What may stand between the groups of a code as a person types it. */
const SEPARATORS = /[\s\-.·_]/gu;

type Crypto = { getRandomValues: (bytes: Uint8Array) => Uint8Array };

const platformRandom = (bytes: Uint8Array): void => {
  const crypto = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (typeof crypto?.getRandomValues !== "function")
    throw new TypeError(
      "createVerificationCode: this platform has no crypto.getRandomValues; pass randomBytes"
    );
  crypto.getRandomValues(bytes);
};

/** Whether a text is a verification code exactly as stored: twelve characters of the alphabet. */
const isVerificationCode = (value: unknown): value is string =>
  typeof value === "string" && CODE.test(value);

/**
 * A new verification code: twelve characters of `VERIFICATION_CODE_ALPHABET` from a secure
 * random source. The program stores it with the document and checks it is not taken (a unique
 * index), drawing another in the vanishing case it is.
 */
const createVerificationCode = (
  options: VerificationCodeOptions = {}
): string => {
  const randomBytes = options.randomBytes ?? platformRandom;
  if (typeof randomBytes !== "function")
    throw new TypeError(
      "createVerificationCode: randomBytes must be a function"
    );
  const bytes = new Uint8Array(VERIFICATION_CODE_LENGTH);
  randomBytes(bytes);
  let code = "";
  for (const byte of bytes)
    code += VERIFICATION_CODE_ALPHABET[byte & 31] as string;
  return code;
};

/**
 * The code a person typed, as stored: spaces, hyphens and dots between the groups dropped,
 * small letters made capital. `null` when what is left is not a code, so a
 * "verify" screen answers "not found" without asking the database.
 */
const normalizeVerificationCode = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const code = value.replace(SEPARATORS, "").toUpperCase();
  return isVerificationCode(code) ? code : null;
};

/** A code in three groups of four for a printed page: `ABCD-EFGH-JKMN`. */
const formatVerificationCode = (code: string): string => {
  if (!isVerificationCode(code))
    throw new RangeError(
      `formatVerificationCode: expected a ${String(VERIFICATION_CODE_LENGTH)}-character verification code`
    );
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
};

export type { VerificationCodeOptions };
export {
  createVerificationCode,
  formatVerificationCode,
  isVerificationCode,
  normalizeVerificationCode,
  VERIFICATION_CODE_ALPHABET,
  VERIFICATION_CODE_LENGTH,
};
