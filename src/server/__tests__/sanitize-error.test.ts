// Unit: sanitizeError/maskSecrets — KHÔNG leak secret (scenario #49 CRITICAL).
import { describe, it, expect } from "bun:test";
import { sanitizeError, maskSecrets } from "@/server/sanitize-error.server";

describe("maskSecrets / sanitizeError", () => {
  const cases: Array<[string, string]> = [
    ["Authorization: Bearer abc123xyz", "Bearer=***"],
    ["key=sk_live_abc123", "key=***"],
    ["token: tkn_999", "token=***"],
    ["secret=shhh", "secret=***"],
    ["password=p@ss", "password=***"],
    ["api_key=ak_123 api-key=ak2", "api_key=*** api-key=***"],
  ];

  it.each(cases)("masks %s → contains %s", (input, expected) => {
    const out = sanitizeError(new Error(input), "ctx");
    expect(out).toContain(expected);
    expect(out).not.toMatch(/abc123xyz|sk_live_abc123|tkn_999|shhh|p@ss|ak_123|ak2/);
  });

  it("maskSecrets leaves non-secret text intact", () => {
    expect(maskSecrets("Đăng bài SP Gạo")).toBe("Đăng bài SP Gạo");
  });
});
