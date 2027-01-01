import { testDatabase } from "@project/db/testing";

/**
 * Vitest globalSetup for integration tests, once for each run:
 * - TEST_DATABASE_URL set → real PostgreSQL: migrate a template database and
 *   clone one database per vitest worker from it.
 * - No TEST_DATABASE_URL → PGlite: build a template with all migrations
 *   applied, or reuse it while they are unchanged. No PostgreSQL needed.
 */
export const { setup } = testDatabase;
