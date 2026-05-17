import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import { createRawWebcastFrame } from "../src/capture/TikTokRawFrame";
import { WebcastPayloadRouter } from "../src/decode/WebcastPayloadRouter";
import { bridgeChatEventSchema, bridgeFollowEventSchema, bridgeGiftEventSchema, bridgeLikeEventSchema } from "../src/types/BridgeEvents";
import { TikTokEventNormalizer } from "../src/decode/TikTokEventNormalizer";

describe("TikTok event normalizer", () => {
  it("validates chat events only from high-confidence chat payloads", () => {
    const normalizer = new TikTokEventNormalizer();
    const event = normalizer.normalizeDecoded({
      method: "WebcastChatMessage",
      payload: {
        user: { uniqueId: "viewer123", nickname: "Viewer Name" },
        content: "hello"
      },
      frameId: "frame_1",
      payloadSha256: "abc"
    });

    expect(event.event).toBe("chat");
    expect(() => bridgeChatEventSchema.parse(event)).not.toThrow();
  });

  it("validates gift events only from high-confidence gift payloads", () => {
    const normalizer = new TikTokEventNormalizer();
    const event = normalizer.normalizeDecoded({
      method: "WebcastGiftMessage",
      payload: {
        user: { uniqueId: "viewer123", nickname: "Viewer Name" },
        gift: { id: "1", name: "Rose", diamondCount: 1 },
        repeatCount: 5,
        repeatEnd: true
      },
      frameId: "frame_2",
      payloadSha256: "def"
    });

    expect(event.event).toBe("gift");
    expect(() => bridgeGiftEventSchema.parse(event)).not.toThrow();
  });

  it("does not shape unknown payloads as chat", () => {
    const normalizer = new TikTokEventNormalizer();
    const event = normalizer.normalizeDecoded({
      method: "WebcastControlMessage",
      payload: {
        text: "not a viewer chat"
      }
    });
    expect(event.event).toBe("unknown");
  });

  it("validates follow events only from high-confidence social payloads", () => {
    const normalizer = new TikTokEventNormalizer();
    const event = normalizer.normalizeDecoded({
      method: "WebcastSocialMessage",
      payload: {
        user: { uniqueId: "newfollower", nickname: "New Follower" },
        displayText: "{0:user} followed the LIVE creator"
      },
      frameId: "frame_3",
      payloadSha256: "ghi"
    });

    expect(event.event).toBe("follow");
    expect(event).toMatchObject({ message: "New Follower followed the LIVE creator" });
    expect(() => bridgeFollowEventSchema.parse(event)).not.toThrow();
  });

  it("validates like events from WebcastLikeMessage payloads", () => {
    const normalizer = new TikTokEventNormalizer();
    const event = normalizer.normalizeDecoded({
      method: "WebcastLikeMessage",
      payload: {
        user: { uniqueId: "liker123", nickname: "Liker Name" },
        count: 1,
        totalLikeCount: 250
      },
      frameId: "frame_4",
      payloadSha256: "jkl"
    });

    expect(event.event).toBe("like");
    expect(event).toMatchObject({
      user: {
        uniqueId: "liker123",
        displayName: "Liker Name"
      },
      like: {
        count: 1,
        totalCount: 250
      }
    });
    expect(() => bridgeLikeEventSchema.parse(event)).not.toThrow();
  });

  it("normalizes generic nested WebcastChatMessage payloads", () => {
    const router = new WebcastPayloadRouter();
    const normalizer = new TikTokEventNormalizer();
    const user = message([
      fieldString(3, "Viewer Name"),
      fieldString(38, "viewer123")
    ]);
    const chatPayload = message([
      fieldString(1, "WebcastChatMessage"),
      fieldBytes(2, message([
        fieldBytes(2, user),
        fieldString(3, "hello from live")
      ]))
    ]);
    const inner = message([fieldBytes(1, chatPayload)]);
    const outer = message([fieldBytes(8, gzipSync(inner))]);
    const rawFrame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws",
      payload: outer,
      sequence: 1
    });
    const events = normalizer.normalizeRoutedPayload(router.route(rawFrame));
    const chat = events.find((event) => event.event === "chat");
    expect(chat).toMatchObject({
      event: "chat",
      message: "hello from live",
      user: {
        uniqueId: "viewer123",
        displayName: "Viewer Name"
      }
    });
  });

  it("normalizes generic nested WebcastGiftMessage payloads", () => {
    const router = new WebcastPayloadRouter();
    const normalizer = new TikTokEventNormalizer();
    const user = message([
      fieldString(3, "Gift Viewer"),
      fieldString(38, "giftviewer")
    ]);
    const giftInfo = message([
      fieldString(2, "Sent Rose"),
      fieldVarint(5, 5655),
      fieldVarint(11, 1),
      fieldString(16, "Rose")
    ]);
    const giftPayload = message([
      fieldString(1, "WebcastGiftMessage"),
      fieldBytes(2, message([
        fieldVarint(2, 5655),
        fieldBytes(7, user),
        fieldVarint(5, 3),
        fieldVarint(6, 3),
        fieldVarint(13, 1),
        fieldBytes(15, giftInfo)
      ]))
    ]);
    const inner = message([fieldBytes(1, giftPayload)]);
    const outer = message([fieldBytes(8, gzipSync(inner))]);
    const rawFrame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws",
      payload: outer,
      sequence: 1
    });
    const events = normalizer.normalizeRoutedPayload(router.route(rawFrame));
    const gift = events.find((event) => event.event === "gift");
    expect(gift).toMatchObject({
      event: "gift",
      user: {
        uniqueId: "giftviewer",
        displayName: "Gift Viewer"
      },
      gift: {
        id: "5655",
        name: "Rose",
        repeatCount: 3,
        diamondCount: 1,
        repeatEnd: true
      }
    });
  });

  it("normalizes generic nested WebcastSocialMessage follow payloads", () => {
    const router = new WebcastPayloadRouter();
    const normalizer = new TikTokEventNormalizer();
    const user = message([
      fieldString(3, "Fresh Follow"),
      fieldString(38, "freshfollow")
    ]);
    const socialPayload = message([
      fieldString(1, "WebcastSocialMessage"),
      fieldBytes(2, message([
        fieldBytes(2, user),
        fieldString(3, "{0:user} followed the LIVE creator")
      ]))
    ]);
    const inner = message([fieldBytes(1, socialPayload)]);
    const outer = message([fieldBytes(8, gzipSync(inner))]);
    const rawFrame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws",
      payload: outer,
      sequence: 1
    });
    const events = normalizer.normalizeRoutedPayload(router.route(rawFrame));
    const follow = events.find((event) => event.event === "follow");
    expect(follow).toMatchObject({
      event: "follow",
      message: "Fresh Follow followed the LIVE creator",
      user: {
        uniqueId: "freshfollow",
        displayName: "Fresh Follow"
      }
    });
  });

  it("normalizes generic nested WebcastLikeMessage payloads", () => {
    const router = new WebcastPayloadRouter();
    const normalizer = new TikTokEventNormalizer();
    const user = message([
      fieldString(3, "Like Viewer"),
      fieldString(38, "likeviewer")
    ]);
    const likePayload = message([
      fieldString(1, "WebcastLikeMessage"),
      fieldBytes(2, message([
        fieldVarint(2, 1),
        fieldVarint(3, 250),
        fieldBytes(5, user)
      ]))
    ]);
    const inner = message([fieldBytes(1, likePayload)]);
    const outer = message([fieldBytes(8, gzipSync(inner))]);
    const rawFrame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws",
      payload: outer,
      sequence: 1
    });
    const events = normalizer.normalizeRoutedPayload(router.route(rawFrame));
    const like = events.find((event) => event.event === "like");
    expect(like).toMatchObject({
      event: "like",
      user: {
        uniqueId: "likeviewer",
        displayName: "Like Viewer"
      },
      like: {
        count: 1,
        totalCount: 250
      }
    });
  });
});

function message(fields: Buffer[]): Buffer {
  return Buffer.concat(fields);
}

function fieldString(fieldNumber: number, value: string): Buffer {
  return fieldBytes(fieldNumber, Buffer.from(value, "utf8"));
}

function fieldBytes(fieldNumber: number, value: Buffer): Buffer {
  return Buffer.concat([
    varint((fieldNumber << 3) | 2),
    varint(value.length),
    value
  ]);
}

function fieldVarint(fieldNumber: number, value: number): Buffer {
  return Buffer.concat([
    varint(fieldNumber << 3),
    varint(value)
  ]);
}

function varint(value: number): Buffer {
  const bytes: number[] = [];
  let current = value;
  while (current >= 0x80) {
    bytes.push((current & 0x7f) | 0x80);
    current >>>= 7;
  }
  bytes.push(current);
  return Buffer.from(bytes);
}
