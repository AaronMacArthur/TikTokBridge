import { gzipSync, brotliCompressSync, deflateSync } from "node:zlib";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { WebcastPayloadRouter } from "../src/decode/WebcastPayloadRouter";

describe("payload handling", () => {
  it("handles raw, gzip, brotli, and deflate candidates safely", () => {
    const router = new WebcastPayloadRouter();
    const raw = Buffer.from("hello");

    expect(router.decodeCandidates(raw).map((candidate) => candidate.encoding)).toContain("raw");
    expect(router.decodeCandidates(gzipSync(raw)).map((candidate) => candidate.encoding)).toContain("gzip");
    expect(router.decodeCandidates(brotliCompressSync(raw)).map((candidate) => candidate.encoding)).toContain("brotli");
    expect(router.decodeCandidates(deflateSync(raw)).map((candidate) => candidate.encoding)).toContain("deflate");
  });

  it("does not crash on malformed compressed payloads", () => {
    const router = new WebcastPayloadRouter();
    expect(() => router.decodeCandidates(Buffer.from([0x1f, 0x8b, 0x00]))).not.toThrow();
  });

  it("extracts nested gzip payloads from protobuf envelopes", () => {
    const router = new WebcastPayloadRouter();
    const inner = gzipSync(Buffer.from([0x0a, 0x05, ...Buffer.from("hello")]));
    const envelope = Buffer.concat([Buffer.from([0x42, inner.length]), inner]);
    const candidates = router.decodeCandidates(envelope);
    expect(candidates.some((candidate) => candidate.encoding === "nested-gzip" && candidate.buffer.includes("hello"))).toBe(true);
  });
});
