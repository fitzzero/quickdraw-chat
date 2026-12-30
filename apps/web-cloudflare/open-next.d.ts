/** Only a build makes this file (scripts/build.ts), and the types are checked without one. */
declare module "*/.open-next/worker.js" {
  const worker: {
    fetch(request: Request, env: unknown, ctx: unknown): Promise<Response>;
  };
  export default worker;
}
