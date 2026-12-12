import { fileURLToPath } from "node:url";

import { library } from "@handijitcom/config/vitest";
import { mergeConfig } from "vitest/config";

const lib = fileURLToPath(new URL("./lib/", import.meta.url));

// Testing Library's cleanup and act environment; the jsdom project only.
const DOM_SETUP = "./vitest.setup.dom.ts";

// Node (the language, the documents, node:sqlite) and jsdom (*.dom.test.ts: parsed documents
// and the editor) projects, at 100 % coverage. The logic-free entry barrels and the type-only
// files are measured by the surface tests.
const preset = library({
  barrels: [
    "lib/index.ts",
    "lib/sqlite.ts",
    "lib/react.ts",
    "lib/types/**",
    "lib/shared/language/ast.ts",
  ],
});

const projects = preset.test?.projects?.map((project) =>
  typeof project === "object" &&
  "test" in project &&
  project.test?.name === "jsdom"
    ? mergeConfig(project, { test: { setupFiles: [DOM_SETUP] } })
    : project
);

export default mergeConfig(
  { ...preset, test: { ...preset.test, projects } },
  {
    resolve: {
      // The published names of this package's entries point at their barrels, as in
      // tsconfig.json: the entries import each other by those names, as consumers do.
      alias: [
        {
          find: /^@handijitcom\/doc-template$/,
          replacement: `${lib}index.ts`,
        },
        {
          find: /^@handijitcom\/doc-template\/(sqlite|react)$/,
          replacement: `${lib}$1.ts`,
        },
      ],
    },
  }
);
