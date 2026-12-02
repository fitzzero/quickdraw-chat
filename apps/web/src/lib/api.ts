/**
 * The API's URL, baked into the bundle at build time (NEXT_PUBLIC_API_URL),
 * else the local API. An empty value (a Docker build argument left unset)
 * counts as none.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
