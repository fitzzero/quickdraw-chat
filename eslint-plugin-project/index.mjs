// Project-local lint rules (see README.md): what is specific to this app.
// Every other rule ships in @fitzzero/quickdraw-lint. oxlint loads this as an
// ESLint-style plugin (`jsPlugins` in .oxlintrc.json), whose rules take
// ESLint's rule API.
import byRoleAndName from "./rules/by-role-and-name.mjs";

export default {
  rules: { "by-role-and-name": byRoleAndName },
};
