import { describe, expect, test } from "vitest";

import { escapeHtml } from "../lib/index";

describe("escapeHtml", () => {
  test("should write the five markup characters as entities", () => {
    expect(escapeHtml(`<a href="x" title='y'>Tom & Jerry</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;Tom &amp; Jerry&lt;/a&gt;"
    );
  });

  test("should leave text without markup, Turkish letters included, as it is", () => {
    expect(escapeHtml("Çağrı Şükrü İğdır öğün ılık")).toBe(
      "Çağrı Şükrü İğdır öğün ılık"
    );
    expect(escapeHtml("")).toBe("");
  });

  test("should not escape twice what it is not given twice", () => {
    expect(escapeHtml("&amp;")).toBe("&amp;amp;");
  });

  test("should drop control characters but keep tab, line feed and carriage return", () => {
    expect(escapeHtml("a\u0000b\u0007c\u001Fd\u007Fe\u0085f\tg\nh\ri")).toBe(
      "abcdef\tg\nh\ri"
    );
  });

  test("should write a finite number as it is", () => {
    expect(escapeHtml(1250)).toBe("1250");
    expect(escapeHtml(-0.5)).toBe("-0.5");
  });

  test("should refuse what is neither a string nor a finite number", () => {
    expect(() => escapeHtml(Number.NaN)).toThrow(
      "escapeHtml: expected a string or a finite number, received NaN"
    );
    expect(() => escapeHtml(Number.POSITIVE_INFINITY)).toThrow(TypeError);
    expect(() => escapeHtml(null as unknown as string)).toThrow(
      "escapeHtml: expected a string or a finite number, received null"
    );
    expect(() => escapeHtml({} as unknown as string)).toThrow(
      "received object"
    );
  });
});
