import { describe, expect, test } from "vitest";

import type { CompileOptions, TemplateErrorCode } from "../../lib/index";
import {
  compileTemplate,
  renderTemplate,
  TemplateError,
} from "../../lib/index";

const errorOf = (
  source: string,
  options: CompileOptions = {}
): TemplateError => {
  try {
    compileTemplate(source, options);
  } catch (error) {
    if (error instanceof TemplateError) return error;
    throw error;
  }
  throw new Error(`compiled: ${source}`);
};

const text = (source: string, data: Record<string, unknown> = {}): string =>
  renderTemplate(source, data, { mode: "text" }).output;

describe("tags", () => {
  test("fields should be read with or without spaces inside the braces", () => {
    expect(text("{{a}}-{{ a }}-{{\ta\n}}", { a: "x" })).toBe("x-x-x");
  });

  test("a backslash before the braces should write them as text", () => {
    expect(text("\\{{a}} {{a}}", { a: "x" })).toBe("{{a}} x");
    expect(text("a\\{{")).toBe("a{{");
  });

  test("comments should write nothing, the long form even with braces inside", () => {
    expect(text("a{{! a note }}b{{!-- {{x}} }} --}}c")).toBe("abc");
  });

  test("text without tags, and lone braces, should be written as they are", () => {
    expect(text("")).toBe("");
    expect(text("a } b }} c {")).toBe("a } b }} c {");
  });

  test("a field name should take any script's letters, digits, _ and -", () => {
    expect(
      text("{{müşteri.adı}} {{a_b-c}} {{list.0}} {{x.1.y}}", {
        müşteri: { adı: "Çağla" },
        "a_b-c": 1,
        list: ["first"],
        x: [{}, { y: "z" }],
      })
    ).toBe("Çağla 1 first z");
  });
});

describe("blocks", () => {
  test("if, else if, else and unless should choose their branch", () => {
    const source =
      "{{#if a}}A{{else if b}}B{{else if c}}C{{else}}-{{/if}}|{{#unless a}}not a{{else}}a{{/unless}}";
    expect(text(source, { a: 1 })).toBe("A|a");
    expect(text(source, { b: 1 })).toBe("B|not a");
    expect(text(source, { c: 1 })).toBe("C|not a");
    expect(text(source, {})).toBe("-|not a");
  });

  test("unless should take an else if chain too", () => {
    const source = "{{#unless a}}no a{{else if b}}a and b{{/unless}}";
    expect(text(source, {})).toBe("no a");
    expect(text(source, { a: 1, b: 1 })).toBe("a and b");
    expect(text(source, { a: 1 })).toBe("");
  });

  test("each should name its item and write else for an empty list", () => {
    const source = "{{#each items as item}}[{{item}}]{{else}}none{{/each}}";
    expect(text(source, { items: ["a", "b"] })).toBe("[a][b]");
    expect(text(source, { items: [] })).toBe("none");
  });

  test("blocks should nest", () => {
    expect(
      text(
        "{{#each rows as row}}{{#each row.cells as cell}}{{#if cell}}{{cell}}{{else}}.{{/if}}{{/each}};{{/each}}",
        { rows: [{ cells: ["a", ""] }, { cells: ["b"] }] }
      )
    ).toBe("a.;b;");
  });

  test("blocks, else, comments and partials alone on their line should take the line", () => {
    const source = [
      "Sayın {{name}},",
      "  {{#each lines as line}}",
      "- {{line}}",
      "  {{else}}",
      "(yok)",
      "  {{/each}}",
      "{{! a note }}",
      "\t{{> sign}}   ",
      "Son",
    ].join("\n");
    const options = { mode: "text" as const, partials: { sign: "İmza\n" } };
    expect(
      renderTemplate(source, { name: "Ali", lines: ["a", "b"] }, options).output
    ).toBe("Sayın Ali,\n- a\n- b\nİmza\nSon");
    expect(renderTemplate(source, { name: "Ali" }, options).output).toBe(
      "Sayın Ali,\n(yok)\nİmza\nSon"
    );
  });

  test("a block that shares its line with text or another tag should keep the line", () => {
    expect(text("a {{#if x}}b{{/if}}\nc", { x: 1 })).toBe("a b\nc");
    expect(text("{{#if x}}{{#if x}}\nb\n{{/if}}{{/if}}", { x: 1 })).toBe(
      "\nb\n"
    );
    expect(text("{{#if x}}  b\n{{/if}}", { x: 1 })).toBe("  b\n");
  });

  test("standalone lines should work with CRLF and at the very start and end", () => {
    expect(text("{{#if x}}\r\na\r\n{{/if}}\r\n", { x: 1 })).toBe("a\r\n");
    expect(text("{{#if x}}\na\n{{/if}}", { x: 1 })).toBe("a\n");
  });
});

describe("syntax errors", () => {
  const cases: [string, TemplateErrorCode, string | null][] = [
    ["a {{b", "unclosed-tag", null],
    ["{{a {{b}}", "unclosed-tag", null],
    ['{{a | default:"x}}', "unclosed-tag", null],
    ["{{! never closed }", "unclosed-tag", null],
    ["{{!-- never closed }}", "unclosed-tag", null],
    ["{{ }}", "empty-tag", null],
    ["{{a b}}", "invalid-expression", "a b"],
    ['{{"a"}}', "invalid-expression", '"a"'],
    ["{{|a}}", "invalid-expression", "|a"],
    ["{{a |}}", "invalid-expression", "a |"],
    ["{{a | 1x}}", "invalid-expression", "a | 1x"],
    ["{{a | money:}}", "invalid-expression", "a | money:"],
    ["{{a | money::}}", "invalid-expression", "a | money::"],
    ["{{a | money:|upper}}", "invalid-expression", "a | money:|upper"],
    ["{{a.}}", "invalid-path", "a."],
    ["{{.a}}", "invalid-path", ".a"],
    ["{{a..b}}", "invalid-path", "a..b"],
    ["{{a$}}", "invalid-path", "a$"],
    ["{{{a}}}", "invalid-path", "{a"],
    ["{{a | default:b$}}", "invalid-path", "b$"],
    [
      `{{${Array.from({ length: 17 }, () => "a").join(".")}}}`,
      "invalid-path",
      null,
    ],
    ["{{#with a}}{{/with}}", "unknown-block", "with"],
    ["{{#}}", "unknown-block", ""],
    ["{{/with}}", "unknown-block", "with"],
    ["{{#if}}{{/if}}", "invalid-expression", "#if"],
    ["{{#if a b}}{{/if}}", "invalid-condition", "a b"],
    ['{{#if "a"}}{{/if}}', "invalid-condition", '"a"'],
    ["{{#if a.}}{{/if}}", "invalid-condition", "a."],
    ["{{#each items}}{{/each}}", "invalid-expression", "#each items"],
    [
      "{{#each items in item}}{{/each}}",
      "invalid-expression",
      "#each items in item",
    ],
    [
      '{{#each "x" as item}}{{/each}}',
      "invalid-expression",
      '#each "x" as item',
    ],
    ["{{#each items as}}{{/each}}", "invalid-expression", "#each items as"],
    [
      '{{#each items as "i"}}{{/each}}',
      "invalid-expression",
      '#each items as "i"',
    ],
    ["{{#each items. as item}}{{/each}}", "invalid-path", "items."],
    ["{{#each items as item.x}}{{/each}}", "invalid-path", "item.x"],
    ["{{#each items as 1x}}{{/each}}", "invalid-path", "1x"],
    ["{{#if a}}", "unclosed-block", "if"],
    ["{{#if a}}{{else if b}}", "unclosed-block", "if"],
    ["{{#each a as b}}{{#if c}}{{/if}}", "unclosed-block", "each"],
    ["{{/if}}", "unexpected-close", "if"],
    ["{{#if a}}{{/each}}", "mismatched-close", "if"],
    ["{{#unless a}}{{else if b}}{{/if}}", "mismatched-close", "unless"],
    ["{{else}}", "unexpected-else", null],
    ["{{#if a}}{{else}}{{else}}{{/if}}", "unexpected-else", null],
    ["{{#if a}}{{else}}{{else if b}}{{/if}}", "unexpected-else", null],
    ["{{#each a as b}}{{else if c}}{{/each}}", "unexpected-else", null],
    ["{{#if a}}{{else b}}{{/if}}", "invalid-expression", "else b"],
    ["{{#if a}}{{else if}}{{/if}}", "invalid-expression", "else if"],
    ["{{#if a}}{{else if b c}}{{/if}}", "invalid-condition", "b c"],
    ["{{> }}", "invalid-expression", ">"],
    ["{{> a b}}", "invalid-expression", "> a b"],
    ["{{> a.b}}", "invalid-expression", "> a.b"],
  ];

  test.each(cases)("%s → %s", (source, code, subject) => {
    const error = errorOf(source);
    expect(error.code).toBe(code);
    if (subject !== null) expect(error.subject).toBe(subject);
  });

  test("blocks nested deeper than 32 should be refused", () => {
    const deep = (depth: number): string =>
      "{{#if a}}".repeat(depth) + "{{/if}}".repeat(depth);
    expect(() => compileTemplate(deep(32))).not.toThrow();
    const error = errorOf(deep(33));
    expect(error.code).toBe("too-deep");
    expect(error.subject).toBe("32");
    expect(error.offset).toBe(32 * "{{#if a}}".length);
  });

  test("a word that only starts like else should be a field", () => {
    expect(text("{{elsewhere}}", { elsewhere: "x" })).toBe("x");
  });

  test("a quoted text should take escaped quotes, and braces, inside it", () => {
    expect(
      text(`{{a | default:"say \\"hi\\" }}"}} {{a | default:'it\\'s'}}`)
    ).toBe(`say "hi" }} it's`);
  });

  test("a decimal number given to a format should be refused", () => {
    const error = errorOf("{{a | scaled:2.5}}");
    expect(error.code).toBe("invalid-argument");
    expect(error.subject).toBe("scaled");
  });

  test("a number given to a format beyond the safe integers should be refused", () => {
    expect(errorOf("{{a | scaled:99999999999999999999}}").code).toBe(
      "invalid-argument"
    );
  });
});
