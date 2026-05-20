import type { BridgeStatusSnapshot, TTSBridgeStatus } from "../types/Status";

export class DiagnosticsStore {
  private snapshot: BridgeStatusSnapshot = {
    version: "0.1.4",
    status: "disabled",
    diagnosticsEnabled: false,
    sessionPresent: false,
    hiddenBrowserRunning: false,
    webcastSocketDetected: false,
    framesReceived: 0,
    framesSent: 0,
    chatEvents: 0,
    giftEvents: 0,
    followEvents: 0,
    likeEvents: 0,
    unknownEvents: 0,
    recentVisibleStrings: []
  };

  constructor(initial?: Partial<BridgeStatusSnapshot>) {
    this.snapshot = { ...this.snapshot, ...initial };
  }

  get(): BridgeStatusSnapshot {
    return {
      ...this.snapshot,
      recentVisibleStrings: [...(this.snapshot.recentVisibleStrings || [])]
    };
  }

  updateStatus(status: TTSBridgeStatus, details: Partial<BridgeStatusSnapshot> = {}): BridgeStatusSnapshot {
    this.snapshot = {
      ...this.snapshot,
      ...details,
      status
    };
    return this.get();
  }

  incrementFrame(direction: "sent" | "received"): void {
    if (direction === "sent") this.snapshot.framesSent += 1;
    else this.snapshot.framesReceived += 1;
    this.snapshot.lastFrameTime = Date.now();
  }

  incrementEvent(type: string): void {
    if (type === "chat") this.snapshot.chatEvents += 1;
    else if (type === "gift") this.snapshot.giftEvents += 1;
    else if (type === "follow") this.snapshot.followEvents += 1;
    else if (type === "like") this.snapshot.likeEvents += 1;
    else if (type === "unknown") this.snapshot.unknownEvents += 1;
    this.snapshot.lastEventTime = Date.now();
  }

  recordVisibleStrings(strings: string[]): void {
    const current = this.snapshot.recentVisibleStrings || [];
    this.snapshot.recentVisibleStrings = [...strings, ...current].slice(0, 50);
  }

  recordError(error: string): void {
    this.snapshot.lastError = error;
  }
}
