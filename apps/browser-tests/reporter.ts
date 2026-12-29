import type { Reporter, TestCase, TestResult } from "playwright/types/testReporter";
import { NOT_BUILT } from "./fixtures.js";

interface Tally {
  passed: number;
  failed: number;
  /** The pages that aren't built, each with how many tests wait for it. */
  readonly waiting: Map<string, number>;
}

/** The last lines of a run: how much of each app works, and what it doesn't have yet. */
export default class AppsReporter implements Reporter {
  private readonly tallies = new Map<string, Tally>();

  public onTestEnd(test: TestCase, { status }: TestResult): void {
    const project = test.parent.project()?.name ?? "";
    const tally = this.tallies.get(project) ?? {
      passed: 0,
      failed: 0,
      waiting: new Map<string, number>(),
    };
    this.tallies.set(project, tally);
    if (status === "skipped") {
      const page = test.annotations
        .find(({ description }) => description?.startsWith(NOT_BUILT) === true)
        ?.description?.slice(NOT_BUILT.length);
      if (page !== undefined) tally.waiting.set(page, (tally.waiting.get(page) ?? 0) + 1);
    } else if (status === test.expectedStatus) {
      tally.passed += 1;
    } else {
      tally.failed += 1;
    }
  }

  public onEnd(): void {
    for (const [project, { passed, failed, waiting }] of this.tallies) {
      const pages = [...waiting].sort(([one], [other]) => one.localeCompare(other));
      const count = pages.reduce((sum, [, tests]) => sum + tests, 0);
      const list = pages.map(([page, tests]) => `${page} (${String(tests)})`).join(", ");
      const rest = count === 0 ? "" : `, ${String(count)} for pages that aren't built: ${list}`;
      process.stdout.write(
        `${project}: ${String(passed)} passed, ${String(failed)} failed${rest}\n`,
      );
    }
  }
}
