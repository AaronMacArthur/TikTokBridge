import { describe, expect, it } from "vitest";
import { detectLoginStateSnapshot, hasLikelyTikTokAuthCookie } from "../src/auth/TikTokLoginWindow";

describe("login status detection", () => {
  it("detects a profile indicator as logged in", () => {
    expect(detectLoginStateSnapshot({
      url: "https://www.tiktok.com/",
      hasProfileIndicator: true,
      hasLoginButton: false
    })).toBe("logged_in");
  });

  it("detects login page as login required", () => {
    expect(detectLoginStateSnapshot({
      url: "https://www.tiktok.com/login",
      hasLoginButton: true,
      bodyText: "Log in to TikTok"
    })).toBe("login_required");
  });

  it("does not treat Google OAuth pages as TikTok login failure", () => {
    expect(detectLoginStateSnapshot({
      url: "https://accounts.google.com/signin",
      hasLoginButton: true,
      bodyText: "Sign in with Google"
    })).toBe("unknown");
  });

  it("detects likely TikTok auth cookies without exposing values", () => {
    expect(hasLikelyTikTokAuthCookie([
      { name: "tt_chain_token", value: "not-enough" },
      { name: "sid_tt", value: "secret" }
    ])).toBe(true);
    expect(hasLikelyTikTokAuthCookie([
      { name: "sid_tt", value: "" }
    ])).toBe(false);
  });
});
