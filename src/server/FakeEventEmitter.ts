import type { BridgeChatEvent, BridgeFollowEvent, BridgeGiftEvent, BridgeLikeEvent, BridgeStatusEvent } from "../types/BridgeEvents";
import type { EventBroadcaster } from "./EventBroadcaster";

export class FakeEventEmitter {
  private timer?: NodeJS.Timeout;
  private counter = 0;

  constructor(private readonly broadcaster: EventBroadcaster, private readonly handle = "fakecreator") {}

  start(intervalMs = 2000): void {
    this.emitStatus("receiving_events");
    this.timer = setInterval(() => this.emitOne(), intervalMs);
    this.emitOne();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  emitOne(): void {
    this.counter += 1;
    const timestamp = Date.now();
    const chat: BridgeChatEvent = {
      event: "chat",
      type: "chat",
      platform: "tiktok",
      source: "ttsbridge",
      id: `fake_chat_${this.counter}`,
      timestamp,
      user: {
        uniqueId: "fakeviewer",
        displayName: "Fake Viewer"
      },
      message: "This is a fake TikTok chat message."
    };
    this.broadcaster.broadcast(chat);

    if (this.counter % 2 === 0) {
      const gift: BridgeGiftEvent = {
        event: "gift",
        type: "gift",
        platform: "tiktok",
        source: "ttsbridge",
        id: `fake_gift_${this.counter}`,
        timestamp: Date.now(),
        user: {
          uniqueId: "fakegifter",
          displayName: "Fake Gifter"
        },
        gift: {
          name: "Rose",
          repeatCount: 3,
          diamondCount: 3,
          repeatEnd: true
        }
      };
      this.broadcaster.broadcast(gift);
    }

    if (this.counter % 3 === 0) {
      const follow: BridgeFollowEvent = {
        event: "follow",
        type: "follow",
        platform: "tiktok",
        source: "ttsbridge",
        id: `fake_follow_${this.counter}`,
        timestamp: Date.now(),
        user: {
          uniqueId: "fakefollower",
          displayName: "Fake Follower"
        },
        message: "Fake Follower followed the LIVE creator"
      };
      this.broadcaster.broadcast(follow);
    }

    const like: BridgeLikeEvent = {
      event: "like",
      type: "like",
      platform: "tiktok",
      source: "ttsbridge",
      id: `fake_like_${this.counter}`,
      timestamp: Date.now(),
      user: {
        uniqueId: "fakeliker",
        displayName: "Fake Liker"
      },
      like: {
        count: 1,
        totalCount: this.counter * 10
      }
    };
    this.broadcaster.broadcast(like);
  }

  private emitStatus(status: BridgeStatusEvent["status"]): void {
    this.broadcaster.broadcast({
      event: "status",
      type: "status",
      source: "ttsbridge",
      status,
      timestamp: Date.now(),
      details: {
        handle: this.handle
      }
    });
  }
}
