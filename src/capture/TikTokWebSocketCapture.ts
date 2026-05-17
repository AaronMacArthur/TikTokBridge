import type { Page, WebSocket as PlaywrightWebSocket } from "playwright";
import { WebcastSocketDetector } from "./WebcastSocketDetector";
import { createRawWebcastFrame, type TikTokRawWebcastFrame } from "./TikTokRawFrame";
import { redactUrl } from "../utils/redact";
import { WebcastPayloadRouter } from "../decode/WebcastPayloadRouter";
import { TikTokEventNormalizer } from "../decode/TikTokEventNormalizer";
import { TikTokDedupe } from "../decode/TikTokDedupe";
import { TikTokGiftStreakTracker } from "../decode/TikTokGiftStreakTracker";
import type { EventBroadcaster } from "../server/EventBroadcaster";
import type { DiagnosticsStore } from "../diagnostics/DiagnosticsStore";
import type { RawFrameLogger } from "../diagnostics/RawFrameLogger";

export type TikTokWebSocketCaptureOptions = {
  broadcaster: EventBroadcaster;
  diagnostics: DiagnosticsStore;
  rawFrameLogger?: RawFrameLogger;
  advancedGiftUpdates?: boolean;
  captureAllTikTokSockets?: boolean;
};

export class TikTokWebSocketCapture {
  private readonly detector = new WebcastSocketDetector();
  private readonly router = new WebcastPayloadRouter();
  private readonly normalizer = new TikTokEventNormalizer();
  private readonly dedupe = new TikTokDedupe();
  private readonly giftStreaks = new TikTokGiftStreakTracker();
  private sequence = 0;
  private socketCounter = 0;

  constructor(private readonly options: TikTokWebSocketCaptureOptions) {}

  async initialize(): Promise<void> {
    await this.router.initialize();
  }

  attachToPage(page: Page): void {
    page.on("websocket", (socket) => this.attachSocket(socket));
  }

  private attachSocket(socket: PlaywrightWebSocket): void {
    const socketId = `socket_${++this.socketCounter}`;
    const urlRedacted = redactUrl(socket.url());
    const likely = this.detector.isLikelyWebcastSocket(socket.url());
    const shouldCapture = likely || (this.options.captureAllTikTokSockets && this.detector.isTikTokSocket(socket.url()));

    if (likely) {
      this.options.diagnostics.updateStatus("connected", {
        webcastSocketDetected: true
      });
      this.options.broadcaster.broadcast({
        event: "status",
        type: "status",
        source: "ttsbridge",
        status: "connected",
        timestamp: Date.now(),
        details: {
          socketId,
          socketUrlRedacted: urlRedacted
        }
      });
    }

    socket.on("framesent", (event) => {
      if (!shouldCapture) return;
      this.captureFrame("sent", socketId, urlRedacted, event.payload);
    });

    socket.on("framereceived", (event) => {
      if (!shouldCapture) return;
      this.captureFrame("received", socketId, urlRedacted, event.payload);
    });

    socket.on("close", () => {
      if (!likely) return;
      this.options.broadcaster.broadcast({
        event: "status",
        type: "status",
        source: "ttsbridge",
        status: "reconnecting",
        timestamp: Date.now(),
        details: { socketId }
      });
    });
  }

  private captureFrame(direction: "sent" | "received", socketId: string, socketUrlRedacted: string, payload: string | Buffer): void {
    const frame = createRawWebcastFrame({
      direction,
      socketId,
      socketUrlRedacted,
      payload,
      sequence: ++this.sequence
    });
    this.options.diagnostics.incrementFrame(direction);
    this.options.rawFrameLogger?.write(frame);

    if (direction === "received") {
      this.processReceivedFrame(frame);
    }
  }

  private processReceivedFrame(frame: TikTokRawWebcastFrame): void {
    this.options.diagnostics.updateStatus("receiving_frames");
    const routed = this.router.route(frame);
    const visibleStrings = routed.candidates.flatMap((candidate) => candidate.proto.visibleStrings);
    if (visibleStrings.length > 0) {
      this.options.diagnostics.recordVisibleStrings(visibleStrings);
    }

    const normalized = this.normalizer.normalizeRoutedPayload(routed);
    for (const event of normalized) {
      if (event.event === "unknown") {
        this.options.diagnostics.incrementEvent("unknown");
        continue;
      }
      if (event.event === "gift") {
        const maybeFinal = this.giftStreaks.process(event);
        if (maybeFinal && this.dedupe.shouldEmit(maybeFinal)) {
          this.options.broadcaster.broadcast(maybeFinal);
        }
      } else if (this.dedupe.shouldEmit(event)) {
        this.options.broadcaster.broadcast(event);
      }
    }

    for (const event of this.giftStreaks.flushExpired()) {
      if (this.dedupe.shouldEmit(event)) {
        this.options.broadcaster.broadcast(event);
      }
    }

    this.options.diagnostics.updateStatus("receiving_events");
  }
}
