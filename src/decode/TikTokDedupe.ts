import type { BridgeEvent } from "../types/BridgeEvents";

export class TikTokDedupe {
  private readonly seen = new Map<string, number>();

  constructor(private readonly ttlMs = 5000) {}

  shouldEmit(event: BridgeEvent, now = Date.now()): boolean {
    const key = this.keyFor(event);
    this.cleanup(now);
    const lastSeen = this.seen.get(key);
    if (lastSeen && now - lastSeen < this.ttlMs) {
      return false;
    }
    this.seen.set(key, now);
    return true;
  }

  private keyFor(event: BridgeEvent): string {
    if (event.event === "chat") {
      return [
        event.event,
        event.user.id,
        event.user.uniqueId,
        event.user.displayName,
        event.message,
        event.raw?.payloadSha256
      ].join("|");
    }
    if (event.event === "gift") {
      return [
        event.event,
        event.user.id,
        event.user.uniqueId,
        event.user.displayName,
        event.gift.id,
        event.gift.name,
        event.gift.repeatCount,
        event.gift.repeatEnd,
        event.raw?.payloadSha256
      ].join("|");
    }
    if (event.event === "follow") {
      return [
        event.event,
        event.user.id,
        event.user.uniqueId,
        event.user.displayName,
        event.raw?.payloadSha256
      ].join("|");
    }
    if (event.event === "like") {
      return [
        event.event,
        event.user?.id,
        event.user?.uniqueId,
        event.user?.displayName,
        event.like.count,
        event.like.totalCount,
        event.raw?.payloadSha256
      ].join("|");
    }
    return JSON.stringify(event);
  }

  private cleanup(now: number): void {
    for (const [key, timestamp] of this.seen) {
      if (now - timestamp >= this.ttlMs) {
        this.seen.delete(key);
      }
    }
  }
}
