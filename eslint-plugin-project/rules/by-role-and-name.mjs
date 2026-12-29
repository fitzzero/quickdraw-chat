// The browser tests run against apps that are drawn in different ways, so they
// may only use what every one of them has: roles, names and texts. A CSS
// selector, a test id, a place in a list or a wait by the clock ties a test to
// one of them.

const NOT_SHARED = new Set([
  "$",
  "$$",
  "$$eval",
  "$eval",
  "evaluate",
  "first",
  "frameLocator",
  "getByTestId",
  "last",
  "locator",
  "nth",
  "waitForSelector",
  "waitForTimeout",
]);

export default {
  meta: {
    type: "problem",
    docs: { description: "browser tests find things by role, name and text" },
    messages: {
      notShared:
        "`{{name}}()` works for one app only: find it by role and name, within `main(page)` when a name is there twice, and wait for what the page shows.",
      guessed:
        "How long something takes, nobody knows on a busy computer: wait for what the page shows, with `expect` or `expect.poll`.",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration({ source }) {
        if (/^(?:node:)?timers\/promises$/u.test(source.value)) {
          context.report({ node: source, messageId: "guessed" });
        }
      },
      CallExpression({ callee }) {
        if (callee.type !== "MemberExpression" || callee.computed) return;
        const { name } = callee.property;
        if (NOT_SHARED.has(name)) {
          context.report({ node: callee.property, messageId: "notShared", data: { name } });
        }
      },
    };
  },
};
