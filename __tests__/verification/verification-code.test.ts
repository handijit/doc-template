import { describe, expect, test, vi } from "vitest";

import {
  createVerificationCode,
  formatVerificationCode,
  isVerificationCode,
  normalizeVerificationCode,
  VERIFICATION_CODE_ALPHABET,
  VERIFICATION_CODE_LENGTH,
} from "../../lib/index";

/** A random source that hands out the given bytes, in turn. */
const bytesOf =
  (...values: number[]) =>
  (bytes: Uint8Array): void => {
    bytes.forEach((_, index) => {
      bytes[index] = values[index % values.length] as number;
    });
  };

describe("the verification code", () => {
  test("the alphabet: 32 characters, digits 2–9 and capitals, none that read alike", () => {
    expect(VERIFICATION_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(VERIFICATION_CODE_ALPHABET).size).toBe(32);
    for (const confusable of ["0", "O", "1", "I", "İ", "ı", "i", "o", "l"])
      expect(VERIFICATION_CODE_ALPHABET).not.toContain(confusable);
    expect(VERIFICATION_CODE_ALPHABET).toMatch(/^[2-9A-Z]+$/u);
    expect(VERIFICATION_CODE_LENGTH).toBe(12);
  });

  test("a code: twelve characters, each byte's five low bits an index into the alphabet", () => {
    expect(createVerificationCode({ randomBytes: bytesOf(0) })).toBe(
      "222222222222"
    );
    expect(createVerificationCode({ randomBytes: bytesOf(31) })).toBe(
      "ZZZZZZZZZZZZ"
    );
    // 32 and 255 wrap to 0 and 31: every byte maps, none is biased.
    expect(
      createVerificationCode({ randomBytes: bytesOf(32, 255, 8, 40) })
    ).toBe("2ZAA2ZAA2ZAA");
  });

  test("by default from the platform's secure random source, a new code each time", () => {
    const spy = vi.spyOn(globalThis.crypto, "getRandomValues");
    const codes = new Set(
      Array.from({ length: 200 }, () => createVerificationCode())
    );
    expect(codes.size).toBe(200);
    for (const code of codes) expect(isVerificationCode(code)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(200);
  });

  test("a platform without crypto.getRandomValues, or a random source that is not a function, is a program's mistake", () => {
    vi.stubGlobal("crypto", undefined);
    expect(() => createVerificationCode()).toThrow(
      /no crypto.getRandomValues; pass randomBytes/
    );
    vi.stubGlobal("crypto", {});
    expect(() => createVerificationCode()).toThrow(TypeError);
    expect(() =>
      createVerificationCode({ randomBytes: "x" as unknown as () => void })
    ).toThrow("createVerificationCode: randomBytes must be a function");
  });

  test("what a code is: exactly twelve characters of the alphabet", () => {
    expect(isVerificationCode("ABCDEFGH2345")).toBe(true);
    expect(isVerificationCode("ABCDEFGH234")).toBe(false);
    expect(isVerificationCode("ABCDEFGH23456")).toBe(false);
    expect(isVerificationCode("ABCDEFGH234O")).toBe(false);
    expect(isVerificationCode("ABCDEFGH2341")).toBe(false);
    expect(isVerificationCode("abcdefgh2345")).toBe(false);
    expect(isVerificationCode(123456789012)).toBe(false);
    expect(isVerificationCode(null)).toBe(false);
  });

  test("a typed code: groups, spaces and small letters made the stored form; anything else null", () => {
    expect(normalizeVerificationCode("abcd-efgh-2345")).toBe("ABCDEFGH2345");
    expect(normalizeVerificationCode(" ABCD EFGH 2345 ")).toBe("ABCDEFGH2345");
    expect(normalizeVerificationCode("abcd.efgh·2345")).toBe("ABCDEFGH2345");
    expect(normalizeVerificationCode("abcd_efgh_2345")).toBe("ABCDEFGH2345");
    expect(normalizeVerificationCode("ABCD-EFGH-234O")).toBeNull();
    expect(normalizeVerificationCode("ABCD-EFGH-234")).toBeNull();
    expect(normalizeVerificationCode("")).toBeNull();
    expect(normalizeVerificationCode(undefined)).toBeNull();
  });

  test("a code for a printed page: three groups of four", () => {
    expect(formatVerificationCode("ABCDEFGH2345")).toBe("ABCD-EFGH-2345");
    expect(() => formatVerificationCode("ABCD-EFGH-2345")).toThrow(RangeError);
  });
});
