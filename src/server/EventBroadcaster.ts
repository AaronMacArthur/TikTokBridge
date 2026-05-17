import type WebSocket from "ws";
import { bridgeEventSchema, makeSystemConnectedEvent, type BridgeEvent } from "../types/BridgeEvents";
import { DiagnosticsStore } from "../diagnostics/DiagnosticsStore";

export class EventBroadcaster {
  private readonly clients = new Set<WebSocket>();
  private readonly recent: BridgeEvent[] = [];
  private readonly maxRecent = 500;

  constructor(
    private readonly version: string,
    private readonly diagnostics: DiagnosticsStore
  ) {}

  addClient(client: WebSocket): void {
    this.clients.add(client);
    client.on("close", () => this.clients.delete(client));
    client.send(JSON.stringify(makeSystemConnectedEvent(this.version)));
    client.send(JSON.stringify(this.currentStatusEvent()));
  }

  broadcast(event: BridgeEvent): void {
    const parsed = bridgeEventSchema.parse(event);
    this.recent.unshift(parsed);
    this.recent.splice(this.maxRecent);
    this.diagnostics.incrementEvent(parsed.event);

    const payload = JSON.stringify(parsed);
    for (const client of this.clients) {
      if (client.readyState === client.OPEN) {
        client.send(payload);
      }
    }
  }

  recentEvents(limit = 100): BridgeEvent[] {
    return this.recent.slice(0, Math.max(0, Math.min(limit, this.maxRecent)));
  }

  stats(): Record<string, unknown> {
    return {
      clients: this.clients.size,
      recentEvents: this.recent.length,
      ...this.diagnostics.get()
    };
  }

  private currentStatusEvent(): BridgeEvent {
    const status = this.diagnostics.get();
    return {
      event: "status",
      type: "status",
      source: "ttsbridge",
      status: status.status,
      timestamp: Date.now(),
      details: {
        handle: status.handle,
        diagnosticsEnabled: status.diagnosticsEnabled,
        sessionPresent: status.sessionPresent,
        hiddenBrowserRunning: status.hiddenBrowserRunning,
        webcastSocketDetected: status.webcastSocketDetected,
        framesReceived: status.framesReceived,
        framesSent: status.framesSent,
        chatEvents: status.chatEvents,
        giftEvents: status.giftEvents,
        followEvents: status.followEvents,
        likeEvents: status.likeEvents,
        unknownEvents: status.unknownEvents,
        lastFrameTime: status.lastFrameTime,
        lastEventTime: status.lastEventTime,
        lastError: status.lastError
      }
    };
  }
}
