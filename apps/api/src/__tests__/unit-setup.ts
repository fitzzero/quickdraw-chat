// Unit test setup: env and patience only, no database.
import { waitPatiently } from "./utils/patient-wait.js";

waitPatiently();

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "error";
