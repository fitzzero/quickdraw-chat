// These tests wait as long for something to appear as the browser tests do, and not only
// Testing Library's one second. The first test of a file also loads its page, a server and a
// database, and on a busy machine that wasn't always enough.
import { configure } from "@testing-library/react";

configure({ asyncUtilTimeout: 5_000 });
