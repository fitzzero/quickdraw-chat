// Integration test setup. Each worker has a database of its own (`testDatabase` in @project/db/testing):
// - Real PostgreSQL (TEST_DATABASE_URL set, e.g. CI): cloned from the template that global-setup migrated.
// - PGlite (no TEST_DATABASE_URL, local default): in memory, from the cached template. No PostgreSQL required.
import { testDatabase } from "@project/db/testing";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { waitPatiently } from "./utils/patient-wait.js";

waitPatiently();

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "error";
process.env.ENABLE_DEV_CREDENTIALS = "true";
// The sign-in's settings, whatever this machine has (utils/auth.ts)
process.env.JWT_SECRET = "test-jwt-secret-of-at-least-32-characters";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.API_URL = "http://localhost:4000";
// No test sends a real push, whatever this machine has
process.env.VAPID_PUBLIC_KEY = "";
process.env.VAPID_PRIVATE_KEY = "";
process.env.VAPID_SUBJECT = "";

// Set default service access for tests (matches production behavior)
// userService:Read allows any authenticated user to view profiles
process.env.SERVICE_DEFAULT_ACCESS = "userService:Read";

// After the test file's own afterAll, which closes its server first
testDatabase.eachTest({ beforeAll, beforeEach, afterAll });
