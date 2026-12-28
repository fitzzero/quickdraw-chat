// Puts the stand-in (zod-browser.ts) in the place of zod, for the browser's build (tsup.config.ts).
import type { Options } from "tsup";

type Plugin = NonNullable<Options["esbuildPlugins"]>[number];

/** `src` is where the stand-in is. */
export const zodBrowser = (src: string): Plugin => ({
  name: "zod-browser",
  setup: (build): void => {
    build.onResolve({ filter: /^zod(?:\/v4)?$/ }, ({ path }) => ({
      path,
      namespace: "zod-browser",
    }));
    build.onLoad({ filter: /^/, namespace: "zod-browser" }, async ({ path }) => {
      // `import * as z` asks for each word by its own name, so all that the real one has are here.
      // Whichever of them nobody asks for isn't in the build
      const real: unknown = await import(path);
      const words = typeof real === "object" && real !== null ? Object.keys(real) : [];
      const own = words.filter((word) => word !== "z" && word !== "default");
      return {
        resolveDir: src,
        contents: [
          'import { z } from "./zod-browser.ts";',
          "const read = (word) => z[word];",
          "export { z, z as default };",
          ...own.map(
            (word, n) =>
              `const word${n} = /* @__PURE__ */ read("${word}"); export { word${n} as ${word} };`,
          ),
        ].join("\n"),
      };
    });
  },
});
