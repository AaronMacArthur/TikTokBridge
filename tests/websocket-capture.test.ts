import { describe, expect, it } from "vitest";
import { WebcastSocketDetector } from "../src/capture/WebcastSocketDetector";
import { normalizeHandle } from "../src/capture/HiddenTikTokCaptureBrowser";

describe("websocket capture helpers", () => {
  it("detects likely TikTok webcast sockets", () => {
    const detector = new WebcastSocketDetector();
    expect(detector.isLikelyWebcastSocket("wss://webcast.tiktok.com/webcast/im/ws?token=secret")).toBe(true);
    expect(detector.isTikTokSocket("wss://mcs-va.tiktokv.com/socket.io/?token=secret")).toBe(true);
    expect(detector.isLikelyWebcastSocket("wss://im-ws.tiktok.com/ws/v2?token=secret")).toBe(true);
    expect(detector.isLikelyWebcastSocket("wss://mcs-va.tiktokv.com/socket.io/?token=secret")).toBe(false);
    expect(detector.isLikelyWebcastSocket("wss://example.com/socket")).toBe(false);
  });

  it("normalizes and validates handles", () => {
    expect(normalizeHandle("@creator_1")).toBe("creator_1");
    expect(() => normalizeHandle("../bad")).toThrow();
  });
});
