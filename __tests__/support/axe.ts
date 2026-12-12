import axe from "axe-core";

// jsdom lays nothing out and paints no colour: contrast and target size are the program's
// browser test's.
const UNMEASURABLE = {
  "color-contrast": { enabled: false },
  "target-size": { enabled: false },
};

/** The accessibility violations under `root`: "<rule>: <element>" per offending node. */
const violationsOf = async (root: Element): Promise<string[]> => {
  // The preview's frame is a sandboxed document of its own; axe cannot reach into it here.
  const result = await axe.run(root, { rules: UNMEASURABLE, iframes: false });
  return result.violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.html}`)
  );
};

export { violationsOf };
