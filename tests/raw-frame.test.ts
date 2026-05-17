import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { createRawWebcastFrame } from "../src/capture/TikTokRawFrame";

describe("raw frame conversion", () => {
  it("converts text frames to the raw frame model", () => {
    const frame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws?token=%5Bredacted%5D",
      payload: "hello",
      sequence: 1
    });

    expect(frame.payloadKind).toBe("text");
    expect(frame.payloadUtf8Preview).toBe("hello");
    expect(frame.byteLength).toBe(5);
    expect(frame.payloadBase64).toBe(Buffer.from("hello").toString("base64"));
    expect(frame.sha256).toHaveLength(64);
  });

  it("converts binary frames without UTF-8 previews", () => {
    const frame = createRawWebcastFrame({
      direction: "sent",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws",
      payload: Buffer.from([0, 1, 2, 3]),
      sequence: 2
    });

    expect(frame.payloadKind).toBe("binary");
    expect(frame.payloadUtf8Preview).toBeUndefined();
    expect(frame.byteLength).toBe(4);
  });
});
