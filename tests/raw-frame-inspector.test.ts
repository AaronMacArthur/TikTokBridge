import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRawWebcastFrame } from "../src/capture/TikTokRawFrame";
import { inspectRawFrameFile } from "../src/diagnostics/RawFrameInspector";

describe("raw frame inspector", () => {
  it("summarizes local raw frame files without dumping payloads", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ttsbridge-inspect-"));
    const file = path.join(dir, "raw.jsonl");
    const frame = createRawWebcastFrame({
      direction: "received",
      socketId: "socket_1",
      socketUrlRedacted: "wss://example.test/ws?token=%5Bredacted%5D",
      payload: Buffer.from([0x12, 0x05, ...Buffer.from("hello")]),
      sequence: 1
    });
    await fs.writeFile(file, `${JSON.stringify(frame)}\n`, "utf8");

    const summary = await inspectRawFrameFile(file, 10);
    expect(summary.inspectedFrames).toBe(1);
    expect(summary.receivedFrames).toBe(1);
    expect(summary.visibleStrings).toContain("hello");
    expect(JSON.stringify(summary)).not.toContain(frame.payloadBase64);
  });
});
