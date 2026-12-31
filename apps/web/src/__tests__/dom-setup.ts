// What jsdom leaves out, or the runtime hides, that these tests need: element
// scrolling (the message list follows its newest message),
// Blob.prototype.arrayBuffer, and jsdom's own storage. Both vitest configs
// list it; in vitest.int.config.ts it runs after the API's test setup,
// before any test's hooks.
import { installJsdomShims } from "@fitzzero/quickdraw-core/testing/client";
import { configure } from "@testing-library/react";
import { PATIENCE, waitPatiently } from "../../../api/src/__tests__/utils/patient-wait";

installJsdomShims();

// Testing Library waits one second for something to appear. The first test of a file
// also loads its page, and in vitest.int.config.ts a server and a database, and on a
// busy machine that wasn't always enough. The same goes for vi.waitFor.
configure({ asyncUtilTimeout: PATIENCE });
waitPatiently();

// Node 25 and later have a localStorage and sessionStorage of their own,
// undefined without --localstorage-file, and vitest's jsdom environment
// keeps a global the runtime already has, so jsdom's storage never shows
// (the sign-in callback reads its return path from sessionStorage). Put
// jsdom's in their place, without reading Node's (which warns): on CI's
// Node 24, which has neither, vitest already put the same objects there.
const jsdom: unknown = Reflect.get(globalThis, "jsdom");
const jsdomWindow: unknown =
  typeof jsdom === "object" && jsdom !== null ? Reflect.get(jsdom, "window") : undefined;
if (typeof jsdomWindow === "object" && jsdomWindow !== null) {
  for (const key of ["localStorage", "sessionStorage"] as const) {
    Object.defineProperty(globalThis, key, {
      value: Reflect.get(jsdomWindow, key),
      configurable: true,
      writable: true,
    });
  }
}
