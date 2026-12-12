import { library } from "@handijitcom/config/eslint";

// One layer per entry (section 21): where its code runs decides what it may import, and
// scripts/verify-build.mjs checks the same on the built files. An entry reaches another only by
// its published name, so a program that loads several holds one copy of each class.
const otherEntries = (own) => ({
  group: [
    ...["shared", "sqlite", "react", "types"]
      .filter((entry) => entry !== own)
      .flatMap((entry) => [`../${entry}/*`, `../../${entry}/*`]),
    "../index",
    "../../index",
    `@handijitcom/doc-template/${own}`,
  ],
  message:
    "Import another entry by its published name: @handijitcom/doc-template or @handijitcom/doc-template/<entry>.",
});

export default [
  ...library({
    rootDir: import.meta.dirname,
    react: ["lib/react/**/*.{ts,tsx}"],
    layers: {
      // The pure entry loads in every process: main, the data process, a page and a worker.
      index: {
        environment: "shared",
        files: ["lib/index.ts", "lib/shared/**/*.ts", "lib/types/**/*.ts"],
        zod: "forbid",
        restrict: [
          {
            group: [
              "@handijitcom/doc-template",
              "@handijitcom/doc-template/*",
              "@handijitcom/data/*",
            ],
            message:
              "The pure entry stands alone; it depends on no other entry and not on @handijitcom/data's SQLite.",
          },
          {
            regex: "^react(-dom)?(/.*)?$",
            message: "The pure entry carries no React.",
          },
          {
            // The design tokens are data (a chart's ink and face); the components are not.
            regex: "^@handijitcom/(ui(?!/design$)|app-kit/react)(/.*)?$",
            message: "The pure entry carries no components.",
          },
        ],
      },
      // The data process (Electron main or Node): node:sqlite through @handijitcom/data.
      sqlite: {
        environment: "main",
        zod: "forbid",
        restrict: [otherEntries("sqlite")],
      },
      // The renderer: the editor on ui and app-kit.
      react: { environment: "renderer", restrict: [otherEntries("react")] },
    },
  }),
  {
    files: ["scripts/**/*.mjs"],
    rules: { "no-console": "off" },
  },
];
