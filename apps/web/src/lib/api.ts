import { previewApiUrl } from "./preview";

const configured = process.env.NEXT_PUBLIC_API_URL;

/**
 * The API's URL, baked into the bundle at build time (NEXT_PUBLIC_API_URL),
 * else the local API. An empty value (a Docker build argument left unset)
 * counts as none.
 */
const bakedApiUrl =
  configured === undefined || configured === "" ? "http://localhost:4000" : configured;

/** The API's URL: the baked one, or in development the one beside a Conveyor preview. */
export const API_URL =
  (process.env.NODE_ENV !== "production" && typeof window !== "undefined"
    ? previewApiUrl(bakedApiUrl, window.location.hostname)
    : undefined) ?? bakedApiUrl;
