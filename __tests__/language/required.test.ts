import { describe, expect, test } from "vitest";

import {
  compileTemplate,
  renderTemplate,
  TemplateError,
} from "../../lib/index";

// A legal text comes as a skeleton with the institution's own text left to a field (SOZLESME
// K5): the document is not printed while that field is empty.

const errorOf = (work: () => unknown): TemplateError => {
  try {
    work();
  } catch (error) {
    return error as TemplateError;
  }
  throw new Error("rendered");
};

const CONSENT = `<h1>Aydınlatma metni</h1>
<p class="hd-text">{{kurum_metni}}</p>
<p>{{kisi.ad}}</p>`;

describe("required fields", () => {
  test("a filled field prints", () => {
    expect(
      renderTemplate(
        CONSENT,
        { kurum_metni: "Kişisel verileriniz…", kisi: { ad: "Ayşe" } },
        { required: [{ field: "kurum_metni", label: "Kurumunuzun metni" }] }
      ).output
    ).toContain("Kişisel verileriniz…");
  });

  test("an empty one stops the render at its tag, its label in the sentence", () => {
    for (const value of [undefined, null, "", "   \n", []]) {
      const error = errorOf(() =>
        renderTemplate(
          CONSENT,
          { kurum_metni: value, kisi: { ad: "Ayşe" } },
          { required: [{ field: "kurum_metni", label: "Kurumunuzun metni" }] }
        )
      );
      expect(error).toBeInstanceOf(TemplateError);
      expect(error).toMatchObject({
        code: "required-empty",
        subject: "kurum_metni",
        line: 2,
        column: 20,
        message:
          "Satır 2, sütun 20: “Kurumunuzun metni” boş. Bu alana kurumunuzun metnini yazmadan belge basılamaz.",
      });
    }
  });

  test("a nested field, by name only (its label is its name), checked in order", () => {
    const error = errorOf(() =>
      renderTemplate(
        CONSENT,
        { kurum_metni: "x", kisi: { ad: " " } },
        { required: ["kurum_metni", "kisi.ad"] }
      )
    );
    expect(error).toMatchObject({
      code: "required-empty",
      subject: "kisi.ad",
      line: 3,
      message:
        "Satır 3, sütun 4: “kisi.ad” boş. Bu alana kurumunuzun metnini yazmadan belge basılamaz.",
    });
  });

  test("a field the template does not print points at its start; an empty label falls back to the name", () => {
    expect(
      errorOf(() =>
        compileTemplate("<p>x</p>").render(
          {},
          { required: [{ field: "imza", label: "" }] }
        )
      )
    ).toMatchObject({ line: 1, column: 1, offset: 0, subject: "imza" });
  });

  test("any other value counts as given: a number, false, a list with an item", () => {
    for (const value of [0, false, ["a"], { a: 1 }])
      expect(() =>
        renderTemplate("{{#if a}}{{/if}}", { a: value }, { required: ["a"] })
      ).not.toThrow();
  });

  test("the words are the program's", () => {
    expect(
      errorOf(() =>
        renderTemplate(
          "{{a}}",
          {},
          {
            required: ["a"],
            texts: { errors: { "required-empty": "{detail} eksik" } },
          }
        )
      ).message
    ).toBe("Satır 1, sütun 1: a eksik");
  });

  test("a list that is not one of names or { field, label } is a program's mistake", () => {
    for (const required of [
      "a",
      [""],
      [3],
      [{ field: "", label: "x" }],
      [{ field: "a" }],
      [["a"]],
    ])
      expect(() =>
        renderTemplate("x", {}, { required: required as never })
      ).toThrow(TypeError);
  });
});
