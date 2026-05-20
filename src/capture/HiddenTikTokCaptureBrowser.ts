import type { BrowserContext } from "playwright";
import { TikTokSessionStore } from "../auth/TikTokSessionStore";
import { detectPageLoginState } from "../auth/TikTokLoginWindow";
import { BridgeHttpServer } from "../server/BridgeHttpServer";
import { TikTokWebSocketCapture } from "./TikTokWebSocketCapture";
import { RawFrameLogger } from "../diagnostics/RawFrameLogger";
import { createLogger } from "../utils/logger";
import { sanitizeError } from "../utils/redact";

export type HiddenCaptureOptions = {
  handle: string;
  headedCaptureDebug?: boolean;
  diagnosticsEnabled?: boolean;
  saveRaw?: boolean;
};

export class HiddenTikTokCaptureBrowser {
  private readonly logger = createLogger("ttsbridge-capture");
  private context?: BrowserContext;
  private rawFrameLogger?: RawFrameLogger;

  constructor(
    private readonly server: BridgeHttpServer,
    private readonly sessionStore = new TikTokSessionStore()
  ) {}

  async start(options: HiddenCaptureOptions): Promise<void> {
    await this.sessionStore.ensureReady();
    const hasSession = await this.sessionStore.hasSession();
    this.server.diagnostics.updateStatus(hasSession ? "starting" : "auth_required", {
      handle: options.handle,
      sessionPresent: hasSession
    });
    if (!hasSession) {
      this.emitStatus("auth_required", options.handle, "TikTok login required. Run TTSBridge auth first.");
      return;
    }

    this.rawFrameLogger = new RawFrameLogger(Boolean(options.saveRaw));
    await this.rawFrameLogger.start();

    try {
      const { chromium } = await import("playwright");
      this.server.diagnostics.updateStatus("opening_hidden_browser", {
        handle: options.handle,
        hiddenBrowserRunning: true
      });
      this.emitStatus("opening_hidden_browser", options.handle);
      this.context = await chromium.launchPersistentContext(this.sessionStore.paths.tiktokProfile, {
        headless: !options.headedCaptureDebug,
        viewport: { width: 1280, height: 900 },
        args: ["--disable-blink-features=AutomationControlled"]
      });

      const page = this.context.pages()[0] ?? await this.context.newPage();
      const capture = new TikTokWebSocketCapture({
        broadcaster: this.server.broadcaster,
        diagnostics: this.server.diagnostics,
        rawFrameLogger: this.rawFrameLogger,
        captureAllTikTokSockets: true
      });
      await capture.initialize();
      capture.attachToPage(page);

      const handle = normalizeHandle(options.handle);
      this.server.diagnostics.updateStatus("waiting_for_live_page", { handle });
      this.emitStatus("waiting_for_live_page", handle);
      await page.goto(`https://www.tiktok.com/@${handle}/live`, {
        waitUntil: "commit",
        timeout: 45000
      });
      await page.waitForLoadState("domcontentloaded", { timeout: 15000 }).catch(() => undefined);
      await page.waitForTimeout(2000);

      const loginState = await detectPageLoginState(page).catch(() => "unknown" as const);
      if (loginState === "login_required") {
        this.server.diagnostics.updateStatus("session_expired", {
          handle,
          hiddenBrowserRunning: false
        });
        this.emitStatus("session_expired", handle, "TikTok session expired. Please run TikTok login again.");
        await this.stop();
        return;
      }

      const liveState = await this.detectLiveState();
      if (liveState === "live_not_found") {
        this.server.diagnostics.updateStatus("live_not_found", { handle });
        this.emitStatus("live_not_found", handle);
        return;
      }

      const snapshot = this.server.diagnostics.get();
      if (!snapshot.webcastSocketDetected && snapshot.framesReceived === 0) {
        this.server.diagnostics.updateStatus("waiting_for_webcast_socket", { handle });
        this.emitStatus("waiting_for_webcast_socket", handle);
      }
    } catch (error) {
      const message = sanitizeError(error);
      this.server.diagnostics.recordError(message);
      this.server.diagnostics.updateStatus("error", {
        hiddenBrowserRunning: false,
        lastError: message
      });
      this.emitStatus("error", options.handle, message);
      this.logger.error({ err: error }, "Hidden TikTok capture failed");
      await this.stop();
    }
  }

  async stop(): Promise<void> {
    await this.rawFrameLogger?.stop();
    if (this.context) {
      await this.context.close().catch(() => undefined);
      this.context = undefined;
    }
    this.server.diagnostics.updateStatus("stopped", {
      hiddenBrowserRunning: false
    });
  }

  private async detectLiveState(): Promise<"ok" | "live_not_found"> {
    if (!this.context) return "ok";
    const page = this.context.pages()[0];
    if (!page) return "ok";
    const body = await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
    const lowered = body.toLowerCase();
    if (lowered.includes("couldn't find this account") || lowered.includes("account doesn't exist")) {
      return "live_not_found";
    }
    return "ok";
  }

  private emitStatus(status: Parameters<typeof this.server.diagnostics.updateStatus>[0], handle: string, message?: string): void {
    this.server.broadcaster.broadcast({
      event: "status",
      type: "status",
      source: "ttsbridge",
      status,
      timestamp: Date.now(),
      details: {
        handle,
        message
      }
    });
  }
}

export function normalizeHandle(handle: string): string {
  const normalized = handle.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9._]{2,32}$/.test(normalized)) {
    throw new Error("Invalid TikTok handle. Use letters, numbers, dots, and underscores only.");
  }
  return normalized;
}
