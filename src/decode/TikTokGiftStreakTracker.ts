import type { BridgeGiftEvent } from "../types/BridgeEvents";

export class TikTokGiftStreakTracker {
  private readonly active = new Map<string, { event: BridgeGiftEvent; updatedAt: number }>();

  constructor(private readonly debounceMs = 1500) {}

  process(event: BridgeGiftEvent, now = Date.now()): BridgeGiftEvent | null {
    const key = this.keyFor(event);
    if (event.gift.repeatEnd) {
      this.active.delete(key);
      return event;
    }
    this.active.set(key, { event, updatedAt: now });
    return null;
  }

  flushExpired(now = Date.now()): BridgeGiftEvent[] {
    const ready: BridgeGiftEvent[] = [];
    for (const [key, state] of this.active) {
      if (now - state.updatedAt >= this.debounceMs) {
        ready.push({
          ...state.event,
          gift: {
            ...state.event.gift,
            repeatEnd: state.event.gift.repeatEnd ?? false
          }
        });
        this.active.delete(key);
      }
    }
    return ready;
  }

  private keyFor(event: BridgeGiftEvent): string {
    return [
      event.user.id,
      event.user.uniqueId,
      event.user.displayName,
      event.gift.id,
      event.gift.name
    ].join("|");
  }
}
