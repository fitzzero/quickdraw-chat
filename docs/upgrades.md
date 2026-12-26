# How upgrades come in

Two files bring new versions as pull requests into `dev`. GitHub reads both on
the default branch. In a new app made from this template that is `main`, so
they work from its first push.

| File                                      | What it brings                                                      | How often    | Who merges it                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------- |
| `.github/workflows/quickdraw-upgrade.yml` | quickdraw's packages, with the edits that its codemod can do        | every day    | a patch release merges by itself on a later run, once its CI is green; a person merges all the rest |
| `.github/dependabot.yml`                  | minor and patch versions of the other packages, in one pull request | once a month | a person                                                                                            |

## Set it up once

1. **Make the branch `dev`**, if the repository has none. GitHub's "Use this
   template" copies only `main`. Without `dev` the daily runs fail.

   ```bash
   git push origin main:dev
   ```

2. **Let workflows open pull requests.** On GitHub, open **Settings → Actions →
   General → Workflow permissions** and turn on **Allow GitHub Actions to create
   and approve pull requests**. It is off by default, and it holds for every
   workflow in the repository. Without it the daily run fails as soon as there
   is a new quickdraw version.
3. **Leave Allow squash merging on** (**Settings → General**). The patches merge
   that way.
4. **Try it:** in the Actions tab, start **Quickdraw upgrade** with "Run
   workflow". It ends green. It opens a pull request if `dev` is behind the
   newest quickdraw version, and nothing otherwise.

## Whose code runs there

The daily workflow runs quickdraw's code in your repository.
`quickdraw-upgrade.yml` only calls
[a workflow in quickdraw's repository](https://github.com/fitzzero/quickdraw/blob/main/.github/workflows/upgrade-app.yml),
always as it is on quickdraw's `main`. So a fix there reaches every app the next
day, and you trust whoever can push to that branch.

- **What it may do:** write to the repository's contents and pull requests, and
  start workflows. It needs that to push a branch, open the pull request, start
  its CI and merge a patch. The call hands over none of your secrets.
- **A patch merges with nobody looking:** `merge-patches: true` allows that. Set
  it to `false`, and every upgrade waits for a person.
- **To stop all of it,** delete `quickdraw-upgrade.yml`. You can still upgrade by
  hand: `bunx @fitzzero/quickdraw-codemod@latest upgrade .`

## What doesn't come by itself

- **Major versions** of any package. They need changes, and often have to wait
  for other packages.
- **The linter, the formatter, knip and `@rallycry/conveyor-skills`.** A new
  version finds or formats something new, or brings a skill whose link has to be
  committed. Take them from the template: [template-chassis.md](template-chassis.md).
- **Versions that quickdraw or OpenTelemetry's 2.x line don't accept.**
  `dependabot.yml` names each one.
- **Security fixes.** Dependabot's security alerts don't cover bun. The daily
  audit (`.github/workflows/advisories.yml`) reports open advisories in an issue.

## A pull request that waits for a person

Merge it on GitHub. For quickdraw's, GitHub also holds back a second CI run until
somebody presses **Approve workflows to run**. The text of the pull request links
to the CI run that counts.

The linked skill `quickdraw-upgrade` says how to finish an upgrade that has
something left to do by hand.
