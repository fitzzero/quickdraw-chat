---
paths:
  - ".oxlintrc.json"
  - "knip.json"
  - "eslint-plugin-project/**/*"
---

# Linting

oxlint, run per package by turbo with type information (`bun run lint`,
each package's `oxlint --type-aware -c ../../.oxlintrc.json src`), then
over the root's own scripts without it (`bun run lint:scripts`: `scripts/`
and `eslint-plugin-project/`), in two layers:

1. **The framework's** — `.oxlintrc.json` extends
   `node_modules/@fitzzero/quickdraw-lint/oxlint.template.jsonc`, which
   extends `oxlint.base.jsonc` (the strict categories, the `no-unsafe-*`
   family, complexity budgets, the `quickdraw` plugin's rules and its path
   overrides for the web app, `packages/shared|db` and tests: the size and
   dependency budgets hold for the web app's `.ts` files and lift for
   components and tests) and adds the design-system rules (no raw strings
   in MUI `Button`, `Typography` and a `Tooltip`'s `title`, and an
   `editable` list on every admin kit). They update with the package: never copy their
   rules here. `node_modules/@fitzzero/quickdraw-lint/README.md` lists every
   quickdraw rule; the linked `quickdraw-services.md` and
   `quickdraw-client.md` say what each one protects.
2. **This app's** — `.oxlintrc.json` holds only what is ours: the
   `plugins` list, `ignorePatterns`, file overrides
   <!-- ── quickdraw-game:start ── -->
   (the netcode bench drives raw sockets and prints, on purpose)
   <!-- ── quickdraw-game:end ── -->
   and the local `project` plugin (`eslint-plugin-project/`), whose one rule,
   `by-role-and-name`, holds for the browser tests.
   `quickdraw/require-describe` is raised from the base's warning to an
   error, so a contract member without a `describe` fails lint;
   `import/no-cycle` and `import/no-duplicates` are raised from the base's
   warnings to errors (a cycle of type imports included); and
   `typescript/prefer-nullish-coalescing`
   checks objects only (below).

Fix the code, not the rule. A rule that must not apply to one line takes an
`// oxlint-disable-next-line <rule> -- <why>` comment; a whole kind of file,
an override here with a reason.

## Type-aware rules

`--type-aware` runs the base's rules that read types (the `no-unsafe-*`
family, `strict-boolean-expressions`, `no-unsafe-type-assertion`,
`return-await`, ...) through `oxlint-tsgolint`, with each package's
tsconfig. A package reads another through its built `dist`, so turbo
builds the packages a package depends on before its lint (`dependsOn:
["^build"]`), and `packages/db` generates its client first.

- A condition says what it tests: `value !== undefined && value !== ""`
  for a string that may be missing, `=== true` for an optional boolean.
- `||` and `??` differ for "", 0 and false. `prefer-nullish-coalescing`
  takes objects only here (`ignorePrimitives`), where they never differ:
  its fix (`lint:fix`) would otherwise turn an empty `NEXT_PUBLIC_API_URL`
  into a set one. Review what `lint:fix` changes like any other diff.
- A cast that narrows (`value as T`) is a check the compiler cannot make:
  parse data from outside the program (JSON, a socket, a peer) with its
  schema, and narrow the rest with a type guard.

## Dead code: knip

`bun run knip` (a CI gate) finds unused files, exports and dependencies in
every workspace. `knip.json` names only what knip cannot find itself from
the packages' scripts, exports and frameworks (the root's scripts, the
service worker, the seed). An export no other module imports is not
exported; a barrel re-exports only what others import from it.

<!-- ── quickdraw-template:start ── -->

A new app's carve-out (`init-fork.sh --without-...`) removes what it deletes
from `knip.json` and the manifests.

<!-- ── quickdraw-template:end ── -->

## A new rule with old violations

There is no baseline: the app has no violations left. To adopt a new rule
before its old violations are fixed, record them with
`node_modules/.bin/quickdraw-lint baseline` (it writes
`.quickdraw-lint-baseline.json`), name the file in
`settings.quickdraw.baseline`, and lint with `quickdraw-lint check`
instead of plain oxlint until the baseline is empty again. Never re-run the
baseline to let a new violation through.

## oxlint extends gotchas

- `overrides` concatenate base first, so an override here on the same glob
  wins; `rules` and `categories` merge per key, this file winning.
- **Not inherited**: `ignorePatterns`, `env`, `globals`, `settings`: declare
  them here.
- Keep the explicit `plugins` array: leaving it out unions oxlint's default
  plugins into the merge and brings surprise diagnostics.
- Globs in `overrides` and `ignorePatterns` match paths as seen from where
  oxlint runs, each package directory: keep them `**/`-prefixed.

## Adding a custom rule

See `eslint-plugin-project/README.md`: add `rules/<name>.mjs`, register it in
`index.mjs`, enable it as `project/<name>` in `.oxlintrc.json` (in an
override when it targets some paths). A rule every quickdraw app should have
belongs upstream in `@fitzzero/quickdraw-lint`.
