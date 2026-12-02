import { describe, expect, it } from "vitest";
import { validateRequest, z } from "./validate-request.js";

/** A response that records the status and the body it was sent. */
function recordingResponse(): {
  res: Parameters<typeof validateRequest>[2];
  sent: { status?: number; body?: unknown };
} {
  const sent: { status?: number; body?: unknown } = {};
  const res = {
    status(code: number) {
      sent.status = code;
      return {
        json(body: unknown) {
          sent.body = body;
        },
      };
    },
  };
  return { res, sent };
}

const schema = z.object({ name: z.string().min(1), count: z.number().int() });

describe("validateRequest", () => {
  it("answers the parsed payload and sends nothing", () => {
    const { res, sent } = recordingResponse();
    expect(validateRequest(schema, { name: "a", count: 2, extra: true }, res)).toEqual({
      name: "a",
      count: 2,
    });
    expect(sent).toEqual({});
  });

  it("answers 400 with each field's errors, naming where the payload was, and undefined", () => {
    const { res, sent } = recordingResponse();
    expect(validateRequest(schema, { name: "", count: 1.5 }, res, "query")).toBeUndefined();
    expect(sent.status).toBe(400);
    expect(sent.body).toMatchObject({
      error: "Invalid request query",
      details: { name: [expect.any(String)], count: [expect.any(String)] },
    });
  });
});
