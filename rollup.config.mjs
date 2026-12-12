import { copyFileSync, mkdirSync } from "node:fs";

import typescript from "@rollup/plugin-typescript";
import { dts } from "rollup-plugin-dts";

// One build per entry and no chunks shared between them (section 21). The sqlite and react
// entries import the pure one by the package's own name, so a program that loads several holds
// one `TemplateError` class and one `DocTemplateStoreError` class.
const ENTRIES = [
  { name: "index", isClient: false },
  { name: "sqlite", isClient: false },
  // The editor: a client module for React Server Components bundlers.
  { name: "react", isClient: true },
];

// The editor's stylesheet ships as written; the consumer imports it after ui's and app-kit's.
const STYLESHEET = ["./lib/react/styles.css", "./build/styles.css"];

// Node's own modules, the peers and the package's own entry names are never bundled.
const external = [
  /^node:/,
  /^react($|\/)/,
  /^react-dom($|\/)/,
  /^@handijitcom\//,
];

// TypeScript alone downlevels to the tsconfig target; no Babel anywhere.
const ts = () =>
  typescript({ tsconfig: "./tsconfig.json", noEmitOnError: true });

const copyStylesheet = () => ({
  name: "copy-stylesheet",
  writeBundle() {
    mkdirSync("./build", { recursive: true });
    copyFileSync(...STYLESHEET);
  },
});

export default ENTRIES.flatMap(({ name, isClient }, index) => {
  const input = `./lib/${name}.ts`;
  // Rollup drops module-level directives, so the boundary is written on the output files.
  const banner = isClient ? '"use client";' : undefined;
  return [
    {
      input,
      external,
      output: [
        { file: `./build/${name}.mjs`, format: "es", sourcemap: true, banner },
        {
          file: `./build/${name}.cjs`,
          format: "cjs",
          exports: "named",
          sourcemap: true,
          banner,
        },
      ],
      plugins: index === 0 ? [ts(), copyStylesheet()] : [ts()],
    },
    {
      // One bundled declaration per entry, written twice: TypeScript reads the format of a
      // declaration file from its extension, so the ESM entry needs a .d.mts next to the .d.ts.
      input,
      external,
      output: [
        { file: `./build/${name}.d.ts`, format: "es" },
        { file: `./build/${name}.d.mts`, format: "es" },
      ],
      plugins: [dts({ tsconfig: "./tsconfig.json" })],
    },
  ];
});
