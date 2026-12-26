import { globSync } from "node:fs";
import path from "node:path";
import { addressOf, expect, test } from "../fixtures.js";

/** The lab's pages, as the build made them: "/lab", "/lab/box" and whatever comes next. */
const BUILT = path.join(import.meta.dirname, "../../web/public/experimental");
const PAGES = globSync("lab/**/index.html", { cwd: BUILT }).map((file) => `/${path.dirname(file)}`);

// quickdraw-ui's own pages. Each newer version of it has to pass here
test("the lab shows its drawings, and each of its pages leads back to the app", async ({
  app,
  open,
}) => {
  test.skip(app.name !== "experimental", "only the experimental app has the lab");
  const page = await open(null, "/lab");
  const drawings = page.getByRole("navigation", { name: "All pages" }).getByRole("button");
  await expect(drawings).not.toHaveCount(0);
  for (const each of PAGES) {
    await page.goto(addressOf(app, each));
    await page.getByRole("link", { name: "Back to the app" }).click();
    await expect(page).toHaveURL(addressOf(app, "/"));
  }
});
