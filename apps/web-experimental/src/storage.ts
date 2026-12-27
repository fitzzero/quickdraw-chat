// What a browser keeps for this app. Some browsers keep nothing for some pages, and throw when
// they're only asked. Then a page goes on without it.

interface Kept {
  readonly get: (name: string) => string | null;
  readonly set: (name: string, value: string) => void;
  readonly remove: (name: string) => void;
}
/** It's looked up each time, because that alone can throw. */
const keptIn = (storage: () => Storage): Kept => ({
  get: (name) => {
    try {
      return storage().getItem(name);
    } catch {
      return null;
    }
  },
  set: (name, value) => {
    try {
      storage().setItem(name, value);
    } catch {
      // Then it's for this page only
    }
  },
  remove: (name) => {
    try {
      storage().removeItem(name);
    } catch {
      // Then nothing was there
    }
  },
});
export const onDevice = keptIn(() => localStorage);
/** In this tab, until it's closed. */
export const inTab = keptIn(() => sessionStorage);
