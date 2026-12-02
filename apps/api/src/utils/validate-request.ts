import { z, type ZodType } from "zod";

export { z };

/** Where a request carries the payload, named in a refusal's message. */
type RequestSource = "body" | "query" | "params" | "headers";

/** What a refusal is sent through: Express's response, or anything with its status and json. */
interface JsonResponse {
  status(code: number): { json(body: unknown): unknown };
}

/**
 * Validate a request payload against a Zod schema. Responds 400 with field
 * errors and returns undefined on failure; returns the parsed data on success.
 *
 *   const body = validateRequest(schema, req.body, res);
 *   if (!body) return;
 */
export function validateRequest<Output>(
  schema: ZodType<Output>,
  source: unknown,
  res: JsonResponse,
  location: RequestSource = "body",
): Output | undefined {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    res.status(400).json({
      error: `Invalid request ${location}`,
      details: z.flattenError(parsed.error).fieldErrors,
    });
    return undefined;
  }
  return parsed.data;
}
