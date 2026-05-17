import { describe, expect, it } from "vitest";
import { TikTokDedupe } from "../src/decode/TikTokDedupe";
import { TikTokGiftStreakTracker } from "../src/decode/TikTokGiftStreakTracker";
import type { BridgeChatEvent, BridgeFollowEvent, BridgeGiftEvent, BridgeLikeEvent } from "../src/types/BridgeEvents";

const chatEvent: BridgeChatEvent = {
  event: "chat",
  type: "chat",
  platform: "tiktok",
  source: "ttsbridge",
  id: "evt_1",
  timestamp: 1,
  user: { uniqueId: "viewer", displayName: "Viewer" },
  message: "hello",
  raw: { payloadSha256: "hash" }
};

const giftEvent: BridgeGiftEvent = {
  event: "gift",
  type: "gift",
  platform: "tiktok",
  source: "ttsbridge",
  id: "evt_2",
  timestamp: 1,
  user: { uniqueId: "viewer", displayName: "Viewer" },
  gift: { name: "Rose", repeatCount: 1, repeatEnd: false }
};

const followEvent: BridgeFollowEvent = {
  event: "follow",
  type: "follow",
  platform: "tiktok",
  source: "ttsbridge",
  id: "evt_3",
  timestamp: 1,
  user: { uniqueId: "follower", displayName: "Follower" },
  message: "Follower followed the LIVE creator",
  raw: { payloadSha256: "follow_hash" }
};

const likeEvent: BridgeLikeEvent = {
  event: "like",
  type: "like",
  platform: "tiktok",
  source: "ttsbridge",
  id: "evt_4",
  timestamp: 1,
  user: { uniqueId: "liker", displayName: "Liker" },
  like: { count: 1, totalCount: 250 },
  raw: { payloadSha256: "like_hash" }
};

describe("dedupe and gift streaks", () => {
  it("dedupes repeated events within TTL", () => {
    const dedupe = new TikTokDedupe(5000);
    expect(dedupe.shouldEmit(chatEvent, 1000)).toBe(true);
    expect(dedupe.shouldEmit({ ...chatEvent, id: "evt_2" }, 1200)).toBe(false);
    expect(dedupe.shouldEmit({ ...chatEvent, id: "evt_3" }, 7000)).toBe(true);
  });

  it("dedupes repeated follow events within TTL", () => {
    const dedupe = new TikTokDedupe(5000);
    expect(dedupe.shouldEmit(followEvent, 1000)).toBe(true);
    expect(dedupe.shouldEmit({ ...followEvent, id: "evt_4", timestamp: 2 }, 1200)).toBe(false);
  });

  it("dedupes repeated like events within TTL", () => {
    const dedupe = new TikTokDedupe(5000);
    expect(dedupe.shouldEmit(likeEvent, 1000)).toBe(true);
    expect(dedupe.shouldEmit({ ...likeEvent, id: "evt_5", timestamp: 2 }, 1200)).toBe(false);
  });

  it("debounces gift streaks until repeat end or expiry", () => {
    const tracker = new TikTokGiftStreakTracker(1000);
    expect(tracker.process(giftEvent, 1000)).toBeNull();
    expect(tracker.flushExpired(1500)).toEqual([]);
    expect(tracker.flushExpired(2200)).toHaveLength(1);

    const finalGift = { ...giftEvent, gift: { ...giftEvent.gift, repeatEnd: true, repeatCount: 3 } };
    expect(tracker.process(finalGift, 3000)).toMatchObject({
      event: "gift",
      gift: { repeatCount: 3, repeatEnd: true }
    });
  });
});
