import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowedOriginsFromEnv,
  apiUrl,
  apiUrlProblem,
  defaultAccessProblem,
  devAuthFlagProblem,
  encryptionKeyProblem,
  isAllowedOrigin,
  isDevelopmentEnv,
  jwtSecretFromEnv,
  trustProxyFromEnv,
} from "./config.js";

const CODESPACE = "https://someone-else-3000.app.github.dev";

/** The variables these tests decide by, unset unless a test sets them. */
const URL_VARIABLES = [
  "API_URL",
  "CLIENT_URL",
  "EXTRA_ALLOWED_ORIGINS",
  "BACKEND_PORT",
  "PORT",
  "TRUST_PROXY",
  "JWT_SECRET",
  "CONVEYOR_WORKSPACE_ID",
] as const;

beforeEach(() => {
  for (const name of URL_VARIABLES) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("allowedOriginsFromEnv", () => {
  it("in production: CLIENT_URL and EXTRA_ALLOWED_ORIGINS, never a Codespace or localhost", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CLIENT_URL", "https://app.example.com");
    vi.stubEnv("EXTRA_ALLOWED_ORIGINS", "https://staging.example.com");
    const allowed = allowedOriginsFromEnv();

    expect(isAllowedOrigin(allowed, "https://app.example.com")).toBe(true);
    expect(isAllowedOrigin(allowed, "https://staging.example.com")).toBe(true);
    // anyone can open a Codespace: in production it would be a sign-in
    // return, a CORS origin and a cookie origin for any GitHub user
    expect(isAllowedOrigin(allowed, CODESPACE)).toBe(false);
    expect(isAllowedOrigin(allowed, "http://localhost:3000")).toBe(false);
    expect(isAllowedOrigin(allowed, "https://evil.example.com")).toBe(false);
  });

  it("with NODE_ENV unset or staging: no localhost either (production's list)", () => {
    vi.stubEnv("CLIENT_URL", "https://app.example.com");
    for (const nodeEnv of [undefined, "staging"]) {
      vi.stubEnv("NODE_ENV", nodeEnv);
      const allowed = allowedOriginsFromEnv();
      expect(isAllowedOrigin(allowed, "https://app.example.com")).toBe(true);
      expect(isAllowedOrigin(allowed, "http://localhost:3000")).toBe(false);
    }
  });

  it("under NODE_ENV development or test: localhost too, and no Codespace", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CLIENT_URL", "http://localhost:3000");
    const allowed = allowedOriginsFromEnv();

    expect(isAllowedOrigin(allowed, "http://localhost:3000")).toBe(true);
    expect(isAllowedOrigin(allowed, "http://localhost:3105")).toBe(true);
    // anyone can open a Codespace, in development too
    expect(isAllowedOrigin(allowed, CODESPACE)).toBe(false);
    expect(isAllowedOrigin(allowed, "https://evil.example.com")).toBe(false);
    // the pattern is anchored
    expect(isAllowedOrigin(allowed, "http://localhost:3000.evil.example.com")).toBe(false);
  });

  it("in a Codespace: its own web app (CLIENT_URL, as load-env.sh derives it), no other", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CLIENT_URL", "https://mine-3000.app.github.dev");
    const allowed = allowedOriginsFromEnv();

    expect(isAllowedOrigin(allowed, "https://mine-3000.app.github.dev")).toBe(true);
    expect(isAllowedOrigin(allowed, CODESPACE)).toBe(false);
  });

  describe("in a Conveyor pod", () => {
    const POD = "abc1def2ghi3jkl4mno5pqr6s";
    const OTHER_POD = "zyx9wvu8tsr7qpo6nml5kji4h";
    const isAllowed = (origin: string): boolean => isAllowedOrigin(allowedOriginsFromEnv(), origin);

    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("CONVEYOR_WORKSPACE_ID", POD);
    });

    it("lets its own previews in, on any port over https", () => {
      expect(isAllowed(`https://3000-${POD}-preview.example.net`)).toBe(true);
      expect(isAllowed(`https://6106-${POD}.preview.example.net`)).toBe(true);
      expect(isAllowed("http://localhost:3000")).toBe(true);
    });

    it("refuses another pod's preview, plain http, and an address that only holds the id", () => {
      expect(isAllowed(`https://3000-${OTHER_POD}-preview.example.net`)).toBe(false);
      expect(isAllowed(`https://3000-${POD}x-preview.example.net`)).toBe(false);
      expect(isAllowed(`http://3000-${POD}-preview.example.net`)).toBe(false);
      expect(isAllowed(`https://evil.example.com/3000-${POD}-preview.example.net`)).toBe(false);
      expect(isAllowed(`https://evil-3000-${POD}-preview.example.net`)).toBe(false);
    });

    it("refuses them under any other NODE_ENV", () => {
      for (const nodeEnv of ["production", "staging", undefined]) {
        vi.stubEnv("NODE_ENV", nodeEnv);
        expect(isAllowed(`https://3000-${POD}-preview.example.net`)).toBe(false);
      }
    });

    it("knows no preview without an id, or with one of another shape", () => {
      for (const id of [undefined, "", "short", `${POD}.*`]) {
        vi.stubEnv("CONVEYOR_WORKSPACE_ID", id);
        expect(isAllowed(`https://3000-${POD}-preview.example.net`)).toBe(false);
      }
    });
  });
});

describe("encryptionKeyProblem", () => {
  it("takes 64 hex characters, or no key", () => {
    expect(encryptionKeyProblem("0123456789abcdef".repeat(4))).toBeNull();
    expect(encryptionKeyProblem("0123456789ABCDEF".repeat(4))).toBeNull();
    expect(encryptionKeyProblem(undefined)).toBeNull();
    expect(encryptionKeyProblem("")).toBeNull();
  });

  it("names a key that would fail every sign-in's encryption", () => {
    expect(encryptionKeyProblem("not-hex")).toMatch(/64 hex characters/);
    // 64 characters, not all hex: Buffer.from would cut it short
    expect(encryptionKeyProblem(`${"0".repeat(63)}g`)).toMatch(/64 hex characters/);
    expect(encryptionKeyProblem("0".repeat(62))).toMatch(/64 hex characters/);
  });
});

describe("apiUrl and apiUrlProblem", () => {
  it("falls back to localhost while every web origin is on this machine", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BACKEND_PORT", "4010");
    expect(apiUrlProblem()).toBeNull();
    expect(apiUrl()).toBe("http://localhost:4010");

    vi.stubEnv("CLIENT_URL", "http://localhost:3000");
    vi.stubEnv(
      "EXTRA_ALLOWED_ORIGINS",
      "http://127.0.0.1:3001, http://app.localhost:3002, http://[::1]:3003",
    );
    expect(apiUrlProblem()).toBeNull();
    expect(apiUrl()).toBe("http://localhost:4010");
  });

  it("refuses the fallback for a web app on another machine, in every NODE_ENV", () => {
    vi.stubEnv("CLIENT_URL", "https://quickdraw-dev.techtree.gg");
    vi.stubEnv("PORT", "5016");
    for (const nodeEnv of ["development", "test", "production"]) {
      vi.stubEnv("NODE_ENV", nodeEnv);
      expect(apiUrlProblem()).toBe(
        "API_URL is required: CLIENT_URL is https://quickdraw-dev.techtree.gg, not this machine, " +
          "so sign-in redirects would point at http://localhost:5016. Set API_URL to the API's public URL",
      );
      expect(() => apiUrl()).toThrow(/API_URL is required/);
    }

    // a phone on the LAN cannot reach this machine's localhost either
    vi.stubEnv("CLIENT_URL", "http://192.168.80.183:3000");
    expect(apiUrlProblem()).toMatch(
      /CLIENT_URL is http:\/\/192\.168\.80\.183:3000, not this machine/,
    );
  });

  it("refuses it for an EXTRA_ALLOWED_ORIGINS entry on another machine", () => {
    vi.stubEnv("CLIENT_URL", "http://localhost:3000");
    vi.stubEnv("EXTRA_ALLOWED_ORIGINS", "http://localhost:3001,https://staging.example.com/");
    expect(apiUrlProblem()).toBe(
      "API_URL is required: EXTRA_ALLOWED_ORIGINS lists https://staging.example.com, not this " +
        "machine, so sign-in redirects would point at http://localhost:4000. Set API_URL to the API's public URL",
    );
  });

  it("takes API_URL whatever the web origins, and an empty one as unset", () => {
    vi.stubEnv("CLIENT_URL", "https://quickdraw-dev.techtree.gg");
    vi.stubEnv("API_URL", "https://quickdraw-io-dev.techtree.gg");
    expect(apiUrlProblem()).toBeNull();
    expect(apiUrl()).toBe("https://quickdraw-io-dev.techtree.gg");

    vi.stubEnv("API_URL", "");
    expect(apiUrlProblem()).toMatch(/^API_URL is required/);
  });
});

describe("trustProxyFromEnv", () => {
  it("trusts one proxy in production, as before", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("API_URL", "https://api.example.com");
    expect(trustProxyFromEnv()).toEqual({ value: 1, source: "production" });
  });

  it("trusts none locally", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(trustProxyFromEnv()).toEqual({ value: false, source: "default" });
    vi.stubEnv("API_URL", "http://localhost:4000");
    expect(trustProxyFromEnv()).toEqual({ value: false, source: "default" });
  });

  it("infers one proxy for a hosted instance outside production: an https API_URL", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("API_URL", "https://quickdraw-io-dev.techtree.gg");
    expect(trustProxyFromEnv()).toEqual({ value: 1, source: "API_URL" });
  });

  it("takes TRUST_PROXY over every default: a number of hops, or false", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUST_PROXY", "2");
    expect(trustProxyFromEnv()).toEqual({ value: 2, source: "TRUST_PROXY" });
    vi.stubEnv("TRUST_PROXY", "false");
    expect(trustProxyFromEnv()).toEqual({ value: false, source: "TRUST_PROXY" });

    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("API_URL", "https://quickdraw-io-dev.techtree.gg");
    vi.stubEnv("TRUST_PROXY", "0");
    expect(trustProxyFromEnv()).toEqual({ value: 0, source: "TRUST_PROXY" });
    vi.stubEnv("TRUST_PROXY", " FALSE ");
    expect(trustProxyFromEnv()).toEqual({ value: false, source: "TRUST_PROXY" });
  });

  it("names a TRUST_PROXY it cannot read, true included: every hop would let a client name its address", () => {
    for (const value of ["true", " TRUE ", "yes", "loopback", "-1", "1.5", "10.0.0.0/8"]) {
      vi.stubEnv("TRUST_PROXY", value);
      expect(trustProxyFromEnv()).toEqual({
        problem: `TRUST_PROXY must be a number of proxy hops (1 behind one proxy, 0 or false for none), not "${value.trim()}"`,
      });
    }
  });
});

describe("isDevelopmentEnv", () => {
  it("is NODE_ENV development or test, and nothing else (unset included)", () => {
    expect(isDevelopmentEnv({ NODE_ENV: "development" })).toBe(true);
    expect(isDevelopmentEnv({ NODE_ENV: "test" })).toBe(true);
    expect(isDevelopmentEnv({})).toBe(false);
    for (const NODE_ENV of ["", "production", "staging", "Development"]) {
      expect(isDevelopmentEnv({ NODE_ENV })).toBe(false);
    }
  });
});

describe("jwtSecretFromEnv", () => {
  it("takes JWT_SECRET in every NODE_ENV", () => {
    vi.stubEnv("NODE_ENV", "staging");
    vi.stubEnv("JWT_SECRET", "a-secret-of-at-least-32-characters-long");
    expect(jwtSecretFromEnv()).toBe("a-secret-of-at-least-32-characters-long");
  });

  it("stands in a development secret under development or test only", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(jwtSecretFromEnv()).toMatch(/DO-NOT-USE-IN-PRODUCTION/u);
    for (const nodeEnv of [undefined, "staging", "production"]) {
      vi.stubEnv("NODE_ENV", nodeEnv);
      expect(() => jwtSecretFromEnv()).toThrow(/JWT_SECRET environment variable is required/u);
    }
  });
});

describe("devAuthFlagProblem", () => {
  it("lets the development sign-ins run under NODE_ENV development or test", () => {
    for (const NODE_ENV of ["development", "test"]) {
      expect(
        devAuthFlagProblem({ NODE_ENV, ENABLE_MOCK_OAUTH: "true", ENABLE_DEV_CREDENTIALS: "true" }),
      ).toBeNull();
    }
  });

  it("names a development sign-in turned on under any other NODE_ENV, unset included", () => {
    expect(devAuthFlagProblem({ NODE_ENV: "production", ENABLE_DEV_CREDENTIALS: "true" })).toBe(
      "ENABLE_DEV_CREDENTIALS=true is not allowed in production",
    );
    expect(devAuthFlagProblem({ NODE_ENV: "staging", ENABLE_MOCK_OAUTH: "true" })).toBe(
      "ENABLE_MOCK_OAUTH=true needs NODE_ENV=development (NODE_ENV is staging)",
    );
    expect(devAuthFlagProblem({ ENABLE_MOCK_OAUTH: "true" })).toBe(
      "ENABLE_MOCK_OAUTH=true needs NODE_ENV=development (NODE_ENV is unset)",
    );
  });

  it("asks nothing of flags left off", () => {
    expect(devAuthFlagProblem({ NODE_ENV: "production" })).toBeNull();
    expect(devAuthFlagProblem({ NODE_ENV: "production", ENABLE_MOCK_OAUTH: "false" })).toBeNull();
  });
});

describe("defaultAccessProblem", () => {
  it("takes Public and Read defaults, or none, in every NODE_ENV", () => {
    for (const NODE_ENV of [undefined, "staging", "production", "development"]) {
      expect(defaultAccessProblem({ NODE_ENV })).toBeNull();
      expect(defaultAccessProblem({ NODE_ENV, SERVICE_DEFAULT_ACCESS: "" })).toBeNull();
      expect(
        defaultAccessProblem({
          NODE_ENV,
          SERVICE_DEFAULT_ACCESS: "userService:Read, chatService:Public",
        }),
      ).toBeNull();
    }
  });

  it("names a default above Read outside development and test, unset included", () => {
    for (const NODE_ENV of [undefined, "staging", "production"]) {
      expect(
        defaultAccessProblem({
          NODE_ENV,
          SERVICE_DEFAULT_ACCESS: "userService:Read, chatService:Moderate",
        }),
      ).toMatch(/^SERVICE_DEFAULT_ACCESS gives every signed-in user chatService:Moderate/u);
      expect(
        defaultAccessProblem({ NODE_ENV, SERVICE_DEFAULT_ACCESS: "userService:Admin" }),
      ).toMatch(/userService:Admin/u);
    }
  });

  it("lets development and test give any default", () => {
    for (const NODE_ENV of ["development", "test"]) {
      expect(
        defaultAccessProblem({ NODE_ENV, SERVICE_DEFAULT_ACCESS: "userService:Admin" }),
      ).toBeNull();
    }
  });
});
