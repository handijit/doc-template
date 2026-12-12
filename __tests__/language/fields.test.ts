import { describe, expect, test } from "vitest";

import { compileTemplate, templateFields } from "../../lib/index";

describe("fields", () => {
  test("should list a message template's placeholders once, in order", () => {
    expect(templateFields("{{ad}} {{ müşteri.no }} {{ad}}")).toEqual([
      "ad",
      "müşteri.no",
    ]);
  });

  test("should name a loop item's fields after the list", () => {
    expect(
      templateFields(
        "{{#each lines as line}}{{line.name}}{{line}}{{line.price | money:line.currency}}{{title}}{{#each line.parts as part}}{{part.code}}{{/each}}{{else}}{{empty}}{{/each}}"
      )
    ).toEqual([
      "lines",
      "lines[].name",
      "lines[]",
      "lines[].price",
      "lines[].currency",
      "title",
      "lines[].parts",
      "lines[].parts[].code",
      "empty",
    ]);
  });

  test("should take conditions, format values and partials, and leave loop values out", () => {
    expect(
      compileTemplate(
        "{{#if a}}{{b | default:c}}{{else}}{{@index}}{{/if}}{{#unless d}}{{/unless}}{{#each @count as x}}{{x}}{{/each}}{{> p}}",
        { partials: { p: "{{e}}{{> q}}", q: "{{f}}" } }
      ).fields
    ).toEqual(["a", "b", "c", "d", "e", "f"]);
  });

  test("a partial included inside a loop should see the loop's item", () => {
    expect(
      templateFields("{{#each lines as line}}{{> row}}{{/each}}", {
        partials: { row: "{{line.name}}" },
      })
    ).toEqual(["lines", "lines[].name"]);
  });

  test("the theme's letterhead and footer should read company and document", () => {
    expect(templateFields("{{> letterhead}}")).toEqual([
      "company.logo",
      "company.name",
      "company.legalName",
      "company.address",
      "company.taxOffice",
      "company.taxNumber",
      "company.mersisNumber",
      "document.title",
      "document.subtitle",
    ]);
    expect(templateFields("{{> footer}}")).toEqual([
      "company.name",
      "company.address",
      "company.phone",
      "company.email",
    ]);
    // Inside a loop whose item is named company, the theme reads the item, as a partial would.
    expect(
      templateFields("{{#each firms as company}}{{> footer}}{{/each}}")
    ).toEqual([
      "firms",
      "firms[].name",
      "firms[].address",
      "firms[].phone",
      "firms[].email",
    ]);
  });
});
