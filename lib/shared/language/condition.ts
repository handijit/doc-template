import type {
  FormulaEnvironment,
  FormulaInput,
  FormulaIssue,
  VariableDeclaration,
} from "@handijitcom/formula";
import { compileFormula, evaluateFormula } from "@handijitcom/formula";

import type { BooleanResult, ConditionTest, FieldPath } from "./ast";
import type { Fail } from "./expression";
import { parsePath } from "./expression";
import { isContainer, NOT_FOUND } from "./resolve";

/** A condition expression's result: `doğru`, `yanlış` or `boş`. */
const CONDITION_RESULT: BooleanResult = Object.freeze({ type: "boolean" });

/** A condition expression's own test. */
type FormulaTest = Extract<ConditionTest, { kind: "formula" }>;

/**
 * The environment a template's condition expressions compile in. Every variable is read as
 * nullable: the data may leave a field out, and an absent or `null` field is `boş` (a
 * comparison with it does not hold). `@handijitcom/formula` checks the declarations and functions
 * here, once, and throws its `TypeError` for a malformed one.
 */
const conditionEnvironment = (conditions: unknown): FormulaEnvironment => {
  if (conditions === undefined) return {};
  if (!isContainer(conditions) || Array.isArray(conditions))
    throw new TypeError(
      "compileTemplate: conditions must be an object with variables and functions"
    );
  const { variables, functions } = conditions as FormulaEnvironment;
  const environment: {
    variables?: Readonly<Record<string, VariableDeclaration>>;
    functions?: FormulaEnvironment["functions"];
  } = {};
  if (variables !== undefined) {
    if (!isContainer(variables) || Array.isArray(variables))
      throw new TypeError(
        "compileTemplate: conditions.variables must be an object of declarations by field name"
      );
    environment.variables = Object.fromEntries(
      Object.entries(variables).map(([name, declaration]) => {
        // A variable is a field of the data, read like a field in a tag.
        if (parsePath(name)?.meta !== null)
          throw new TypeError(
            `compileTemplate: the condition variable "${name}" is not a field name`
          );
        return [
          name,
          isContainer(declaration)
            ? { ...declaration, nullable: true }
            : declaration,
        ];
      })
    ) as Readonly<Record<string, VariableDeclaration>>;
  }
  if (functions !== undefined) environment.functions = functions;
  compileFormula("doğru", { ...environment, result: CONDITION_RESULT });
  return environment;
};

/**
 * Compiles a condition expression at `offset` of its source. Its first problem is an
 * `invalid-condition` at the problem's own place, with `@handijitcom/formula`'s Turkish sentence.
 */
const compileCondition = (
  expression: string,
  offset: number,
  environment: FormulaEnvironment,
  fail: Fail
): FormulaTest => {
  const compiled = compileFormula(expression, {
    ...environment,
    result: CONDITION_RESULT,
  });
  if (!compiled.ok) {
    const [issue] = compiled.issues as [(typeof compiled.issues)[number]];
    return fail(
      "invalid-condition",
      offset + issue.start,
      expression,
      issue.message
    );
  }
  return {
    kind: "formula",
    formula: compiled.formula,
    source: expression,
    // The environment took only names that are field names.
    variables: compiled.formula.variables.map((name) => ({
      name,
      path: parsePath(name) as FieldPath,
    })),
    offset,
  };
};

/**
 * Evaluates a condition expression, each variable read from its field (`read`); `null` and an
 * absent field are `boş`. Holds only for `doğru`; a problem the values make (a division by
 * zero) comes back as `@handijitcom/formula`'s issue. A value that does not fit its declaration
 * is formula's `TypeError`, as a program's format throws as it is.
 */
const evaluateCondition = (
  test: FormulaTest,
  read: (path: FieldPath) => unknown,
  today: string | undefined
): boolean | FormulaIssue => {
  // Entries, not assignments: a variable named `__proto__` stays a value.
  const values = Object.fromEntries(
    test.variables.map(({ name, path }): [string, FormulaInput] => {
      const value = read(path);
      return [
        name,
        value === NOT_FOUND || value === undefined
          ? null
          : (value as FormulaInput),
      ];
    })
  );
  const result = evaluateFormula(
    test.formula,
    values,
    today === undefined ? {} : { today }
  );
  return result.ok ? result.value === true : result.issue;
};

export type { FormulaTest };
export { compileCondition, conditionEnvironment, evaluateCondition };
