// ============================================================================
// Access Control Types
// ============================================================================

const ACCESS_LEVELS = ["Public", "Read", "Moderate", "Admin"] as const;

export type AccessLevel = (typeof ACCESS_LEVELS)[number];

/** Whether `value` is one of the four access levels, without loading a schema in the browser. */
export function isAccessLevel(value: unknown): value is AccessLevel {
  return typeof value === "string" && ACCESS_LEVELS.some((level) => level === value);
}
