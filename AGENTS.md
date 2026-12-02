# Agent instructions

This repository's instructions for coding agents are in `CLAUDE.md`. Read it
first: the commands (always `bun run <script>`), the layout and the
framework's guidance.

- `.claude/rules/*.md`: the app's patterns, one file a subject. Each names
  the files it covers in its `paths:` frontmatter: read the ones that match
  the files you change. The `quickdraw-*.md` rules link to the framework's
  own (`@fitzzero/quickdraw-skills`): never edit them.
- `.claude/skills/*/SKILL.md`: workflows step by step (adding a service, the
  API reference, Conveyor's build and review loops).
- `CONTRIBUTING.md`: the branch contract (pull requests target `dev`) and
  the checks to run before you push.
- `docs/template-chassis.md`: what a fork keeps aligned with the template.
