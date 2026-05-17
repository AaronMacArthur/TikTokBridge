import type { Page } from "playwright";

export type LoginStateSnapshot = {
  url: string;
  hasProfileIndicator?: boolean;
  hasLoggedInNavIndicator?: boolean;
  hasLoginButton?: boolean;
  bodyText?: string;
};

const TIKTOK_AUTH_COOKIE_NAMES = new Set([
  "sessionid",
  "sessionid_ss",
  "sid_tt",
  "sid_guard",
  "uid_tt",
  "uid_tt_ss"
]);

export function detectLoginStateSnapshot(snapshot: LoginStateSnapshot): "logged_in" | "login_required" | "unknown" {
  const url = snapshot.url.toLowerCase();
  const body = (snapshot.bodyText || "").toLowerCase();
  const isTikTokUrl = url.includes("tiktok.com");
  const isOAuthUrl = url.includes("accounts.google.com")
    || url.includes("facebook.com")
    || url.includes("appleid.apple.com");

  if (snapshot.hasProfileIndicator || snapshot.hasLoggedInNavIndicator) return "logged_in";
  if (isOAuthUrl) return "unknown";
  if (isTikTokUrl && (url.includes("/login") || url.includes("login?"))) return "login_required";
  if (snapshot.hasLoginButton && !body.includes("profile")) return "login_required";
  if (body.includes("log in to tiktok") || body.includes("sign up for tiktok")) return "login_required";
  return "unknown";
}

export function hasLikelyTikTokAuthCookie(cookies: Array<{ name: string; value?: string }>): boolean {
  return cookies.some((cookie) => TIKTOK_AUTH_COOKIE_NAMES.has(cookie.name.toLowerCase()) && Boolean(cookie.value));
}

export async function detectPageLoginState(page: Page): Promise<"logged_in" | "login_required" | "unknown"> {
  const snapshot = await page.evaluate(() => {
    const profileSelectors = [
      "[data-e2e='profile-icon']",
      "[data-e2e='nav-profile']",
      "[data-e2e='profile-avatar']",
      "[data-e2e*='profile']",
      "button[aria-label*='Profile' i]",
      "a[href*='/@'][data-e2e*='profile']",
      "a[href^='/@']"
    ];
    const loggedInNavSelectors = [
      "[data-e2e='nav-inbox']",
      "[data-e2e='inbox-icon']",
      "[data-e2e='upload-icon']",
      "a[href*='/upload']"
    ];
    const loginSelectors = [
      "[data-e2e='top-login-button']",
      "button[data-e2e='login-button']",
      "a[href*='/login']"
    ];
    return {
      url: location.href,
      hasProfileIndicator: profileSelectors.some((selector) => Boolean(document.querySelector(selector))),
      hasLoggedInNavIndicator: loggedInNavSelectors.some((selector) => Boolean(document.querySelector(selector))),
      hasLoginButton: loginSelectors.some((selector) => Boolean(document.querySelector(selector))),
      bodyText: document.body?.innerText?.slice(0, 2000) || ""
    };
  });
  return detectLoginStateSnapshot(snapshot);
}
