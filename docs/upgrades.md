# How upgrades come in

Two files bring new versions as pull requests into `dev`. GitHub reads both on
the default branch. In a new app made from this template that is `main`, so
they work from its first push.

| File                                      | What it brings                                                      | How often    | Who merges it                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------- |
| `.github/workflows/quickdraw-upgrade.yml` | quickdraw's packages, with the edits that its codemod can do        | every day    | a patch release merges by itself on a later run, once its CI is green; a person merges all the rest |
| `.github/dependabot.yml`                  | minor and patch versions of the other packages, in one pull request | once a month | a person                                                                                            |

## Set it up once

1. **Bring the renamed app to the branch `dev`.** Without `dev` the daily runs
   fail. In a new app, push to it also if it exists: a `dev` that came with
   the template still has the template's names, port and database.

   ```bash
   git push origin main:dev
   ```

   With GitHub's "Use this template", leave **Include all branches** off.
   Otherwise `dev` is a copy of the template's that shares no history with
   `main`, and git refuses the push. In a new app where nobody has worked on
   `dev` yet, delete that branch on GitHub and push again. An app that already
   works on its `dev` skips this step.

2. **Let workflows open pull requests.** On GitHub, open **Settings → Actions →
   General → Workflow permissions** and turn on **Allow GitHub Actions to create
   and approve pull requests**. In a personal account it is off by default. A
   repository in an organization takes over the organization's setting. It holds
   for every workflow in the repository. Without it the daily run fails as soon
   as there is a new quickdraw version.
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
- **To stop all of it,** delete `quickdraw-upgrade.yml`. The daily runs stop once
  the file is gone from the default branch. You can still upgrade by hand:
  `bunx @fitzzero/quickdraw-codemod@latest upgrade .`

The checks are quickdraw's, too: `ci.yml` and `advisories.yml` call
[`app-ci.yml`](https://github.com/fitzzero/quickdraw/blob/main/.github/workflows/app-ci.yml) and
[`app-advisories.yml`](https://github.com/fitzzero/quickdraw/blob/main/.github/workflows/app-advisories.yml)
there. They get no secrets either. The first may only read, and the second may also write issues.

## What doesn't come by itself

- **Major versions** of any package but quickdraw's. They need changes, and often
  have to wait for other packages. Quickdraw's own do come as a pull request,
  and a person merges it.
- **The linter, the formatter, knip and `@rallycry/conveyor-skills`.** A new
  version finds or formats something new, or brings a skill whose link has to be
  committed. Take them from the template: [template-chassis.md](template-chassis.md).
  <!-- ── quickdraw-experimental:start ── -->
- **A minor version of quickdraw-ui,** which draws the web app that everybody gets, and knows what a
  board is. Before its 1.0, such a version can ask for a change to the app, so a person takes it.
  `bun run --cwd apps/web-experimental ui:update` puts the newest one into all three packages that name
  it, or the version that stands behind it, and runs the tests that are about it. Its
  [changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md) says what to change.
  Does your server have boards already? Then read
  ["A deploy while people draw"](../DEPLOYMENT.md#a-deploy-while-people-draw) first. Its patches come
  with Dependabot's pull request. That one is red when the app uses something of its `/unstable` that has
  changed, because that can happen in any version. Then a person finishes it, too.
  <!-- ── quickdraw-experimental:end ── -->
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
