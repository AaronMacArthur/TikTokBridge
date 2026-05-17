import type { BrowserContext, Page } from "playwright";
import { TikTokSessionStore } from "./TikTokSessionStore";
import { detectPageLoginState, hasLikelyTikTokAuthCookie } from "./TikTokLoginWindow";
import { createLogger } from "../utils/logger";
import { sanitizeError } from "../utils/redact";

export type AuthOptions = {
  timeoutMs?: number;
};

export class TikTokAuthManager {
  private readonly logger = createLogger("ttsbridge-auth");

  constructor(private readonly sessionStore = new TikTokSessionStore()) {}

  async authenticate(options: AuthOptions = {}): Promise<void> {
    await this.sessionStore.ensureReady();
    await this.sessionStore.updateStatus("auth_window_open");

    const timeoutMs = options.timeoutMs ?? 10 * 60 * 1000;
    let context: BrowserContext | undefined;

    try {
      const { chromium } = await import("playwright");
      context = await chromium.launchPersistentContext(this.sessionStore.paths.tiktokProfile, {
        headless: false,
        viewport: { width: 1280, height: 900 },
        args: ["--disable-blink-features=AutomationControlled"]
      });
      const page = context.pages()[0] ?? await context.newPage();
      await page.goto("https://www.tiktok.com/login", { waitUntil: "domcontentloaded", timeout: 60000 });
      await this.waitForManualLogin(context, timeoutMs);
      await this.sessionStore.markAuthenticated();
      await this.sessionStore.updateStatus("auth_success");
      this.logger.info("TikTok login verified. Closing login window.");
    } catch (error) {
      const message = sanitizeError(error);
      await this.sessionStore.updateStatus("auth_failed", { lastError: message });
      this.logger.error({ err: error }, "TikTok authentication failed");
      throw new Error(message);
    } finally {
      if (context) {
        await context.close().catch(() => undefined);
      }
    }
  }

  async hasValidSavedSession(): Promise<boolean> {
    return this.sessionStore.hasSession();
  }

  private async waitForManualLogin(context: BrowserContext, timeoutMs: number): Promise<void> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const pages = context.pages().filter((openPage) => !openPage.isClosed());
      if (pages.length === 0) {
        throw new Error("Login window was closed before TikTok login could be verified.");
      }

      if (await this.anyPageLooksLoggedIn(pages)) {
        return;
      }

      if (await this.hasTikTokSessionCookie(context)) {
        const verified = await this.verifySessionOnTikTokPage(context, pages);
        if (verified) {
          return;
        }
      }

      await pages[0].waitForTimeout(1500);
    }

    throw new Error("Timed out waiting for manual TikTok login.");
  }

  private async anyPageLooksLoggedIn(pages: Page[]): Promise<boolean> {
    for (const page of pages) {
      if (!page.url().toLowerCase().includes("tiktok.com")) continue;
      const state = await detectPageLoginState(page).catch(() => "unknown" as const);
      if (state === "logged_in") {
        return true;
      }
    }
    return false;
  }

  private async hasTikTokSessionCookie(context: BrowserContext): Promise<boolean> {
    const cookies = await context.cookies(["https://www.tiktok.com"]).catch(() => []);
    return hasLikelyTikTokAuthCookie(cookies);
  }

  private async verifySessionOnTikTokPage(context: BrowserContext, pages: Page[]): Promise<boolean> {
    const page = pages.find((candidate) => candidate.url().toLowerCase().includes("tiktok.com")) ?? await context.newPage();
    const currentUrl = page.url().toLowerCase();

    if (!currentUrl.includes("tiktok.com") || currentUrl.includes("/login")) {
      await page.goto("https://www.tiktok.com/", { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => undefined);
    }

    const state = await detectPageLoginState(page).catch(() => "unknown" as const);
    if (state === "logged_in") return true;

    const url = page.url().toLowerCase();
    return url.includes("tiktok.com") && !url.includes("/login") && await this.hasTikTokSessionCookie(context);
  }
}
