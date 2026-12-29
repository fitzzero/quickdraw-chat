import { setup } from "../api/src/__tests__/utils/global-setup.js";

/** The database that every worker opens a copy of, as in global-setup.ts. What else that one checks is about Next's own server. */
export default async function cloudflareSetup(): Promise<void> {
  delete process.env.TEST_DATABASE_URL;
  await setup();
}
