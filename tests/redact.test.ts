import { describe, expect, it } from "vitest";
import { redactSensitiveFields, redactUrl } from "../src/utils/redact";

describe("redaction", () => {
  it("redacts all query values from URLs", () => {
    const redacted = redactUrl("wss://webcast.tiktok.com/ws?msToken=secret&room_id=123&X-Bogus=abc");
    expect(redacted).toContain("msToken=%5Bredacted%5D");
    expect(redacted).toContain("room_id=%5Bredacted%5D");
    expect(redacted).toContain("X-Bogus=%5Bredacted%5D");
    expect(redacted).not.toContain("secret");
    expect(redacted).not.toContain("abc");
  });

  it("redacts sensitive fields recursively", () => {
    const value = redactSensitiveFields({
      sessionPresent: false,
      sessionid: "secret",
      nested: {
        passport_csrf_token: "csrf",
        socketUrl: "wss://example.test/ws?token=secret&ok=yes",
        headers: {
          cookie: "sid=secret",
          authorization: "Bearer secret",
          normal: "value"
        }
      }
    });

    expect(value.sessionPresent).toBe(false);
    expect(value.sessionid).toBe("[redacted]");
    expect(value.nested.passport_csrf_token).toBe("[redacted]");
    expect(value.nested.socketUrl).not.toContain("secret");
    expect(value.nested.headers.cookie).toBe("[redacted]");
    expect(value.nested.headers.authorization).toBe("[redacted]");
    expect(value.nested.headers.normal).toBe("value");
  });
});
