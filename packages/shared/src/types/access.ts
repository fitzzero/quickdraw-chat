// ============================================================================
// Access Control Types
// ============================================================================

/** The four levels, lowest first: grants in `User.serviceAccess`, access lists. */
export const ACCESS_LEVELS = ["Public", "Read", "Moderate", "Admin"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

/** Whether it's one of the four, for a page, which has no schema to check that with. */
export function isAccessLevel(value: unknown): value is AccessLevel {
  return ACCESS_LEVELS.some((level) => level === value);
}
