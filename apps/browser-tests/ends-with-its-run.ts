/**
 * Whatever loads this ends with whoever has started it, at most a second later: `run.ts` with the
 * command that somebody has typed, or a server with the test that needs it. When one of them is killed,
 * nobody is left to tell the next one, so each of them looks by itself. quickdraw does the same for the
 * build, Playwright and the web server.
 *
 * `BEGUN_BY` is the process that has started it. Without that it's the one that is there now, which
 * misses whoever has gone already.
 */
const { BEGUN_BY = String(process.ppid) } = process.env;
// What this one starts has somebody else above it
delete process.env.BEGUN_BY;

function look(): void {
  // Whoever loses its parent gets another one from the system
  if (String(process.ppid) !== BEGUN_BY) process.exit(1);
}
look();
setInterval(look, 1000).unref();
