import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";

export type TikTokRawWebcastFrame = {
  id: string;
  timestamp: number;
  direction: "sent" | "received";
  socketId: string;
  socketUrlRedacted: string;
  payloadKind: "text" | "binary";
  payloadBase64: string;
  payloadUtf8Preview?: string;
  byteLength: number;
  sha256: string;
  sequence: number;
};

export type RawFrameInput = {
  direction: "sent" | "received";
  socketId: string;
  socketUrlRedacted: string;
  payload: string | Buffer;
  sequence: number;
};

export function createRawWebcastFrame(input: RawFrameInput): TikTokRawWebcastFrame {
  const isText = typeof input.payload === "string";
  const buffer = Buffer.isBuffer(input.payload)
    ? input.payload
    : Buffer.from(input.payload, "utf8");
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const preview = isText ? buffer.toString("utf8", 0, Math.min(buffer.length, 160)) : undefined;

  return {
    id: `frame_${Date.now()}_${input.sequence}`,
    timestamp: Date.now(),
    direction: input.direction,
    socketId: input.socketId,
    socketUrlRedacted: input.socketUrlRedacted,
    payloadKind: isText ? "text" : "binary",
    payloadBase64: buffer.toString("base64"),
    payloadUtf8Preview: preview,
    byteLength: buffer.byteLength,
    sha256,
    sequence: input.sequence
  };
}
