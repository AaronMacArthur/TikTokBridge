import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { Buffer } from "node:buffer";
import type { TikTokRawWebcastFrame } from "../capture/TikTokRawFrame";
import { GenericProtoInspector, type ProtoInspectionResult } from "./GenericProtoInspector";
import { SchemaDecoder, type SchemaDecodeResult } from "./SchemaDecoder";

export type PayloadEncoding = "raw" | "gzip" | "brotli" | "deflate" | "nested-gzip";

export type RoutedPayload = {
  frame: TikTokRawWebcastFrame;
  candidates: Array<{
    encoding: PayloadEncoding;
    buffer: Buffer;
    proto: ProtoInspectionResult;
    schema: SchemaDecodeResult[];
    json?: unknown;
  }>;
  errors: string[];
};

export class WebcastPayloadRouter {
  private readonly inspector = new GenericProtoInspector();

  constructor(private readonly schemaDecoder = new SchemaDecoder()) {}

  async initialize(): Promise<void> {
    await this.schemaDecoder.load();
  }

  route(frame: TikTokRawWebcastFrame): RoutedPayload {
    const baseBuffer = Buffer.from(frame.payloadBase64, "base64");
    const candidates = this.decodeCandidates(baseBuffer);
    const errors: string[] = [];

    return {
      frame,
      candidates: candidates.map((candidate) => {
        const json = this.tryJson(candidate.buffer);
        const proto = this.inspector.inspect(candidate.buffer);
        const schema = this.schemaDecoder.decode(candidate.buffer);
        errors.push(...proto.parseErrors);
        return {
          ...candidate,
          proto,
          schema,
          json
        };
      }),
      errors
    };
  }

  decodeCandidates(buffer: Buffer): Array<{ encoding: PayloadEncoding; buffer: Buffer }> {
    const candidates: Array<{ encoding: PayloadEncoding; buffer: Buffer }> = [
      { encoding: "raw", buffer }
    ];

    if (buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b) {
      this.tryDecompress("gzip", buffer, gunzipSync, candidates);
    }
    if (this.looksLikeZlib(buffer)) {
      this.tryDecompress("deflate", buffer, inflateSync, candidates);
    }
    if (buffer.length <= 64 * 1024) {
      this.tryDecompress("brotli", buffer, brotliDecompressSync, candidates);
    }
    this.addNestedGzipCandidates(buffer, candidates);

    return this.uniqueCandidates(candidates);
  }

  private tryJson(buffer: Buffer): unknown | undefined {
    const text = buffer.toString("utf8");
    if (!text.trim().startsWith("{") && !text.trim().startsWith("[")) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  private tryDecompress(
    encoding: PayloadEncoding,
    buffer: Buffer,
    fn: (input: Buffer) => Buffer,
    candidates: Array<{ encoding: PayloadEncoding; buffer: Buffer }>
  ): void {
    try {
      const decompressed = fn(buffer);
      if (decompressed.length > 0 && decompressed.length <= 1024 * 1024) {
        candidates.push({ encoding, buffer: decompressed });
      }
    } catch {
      // Malformed or incompatible payloads are normal; diagnostics can inspect route errors.
    }
  }

  private addNestedGzipCandidates(
    buffer: Buffer,
    candidates: Array<{ encoding: PayloadEncoding; buffer: Buffer }>,
    depth = 0
  ): void {
    if (depth > 4 || buffer.length < 4 || buffer.length > 1024 * 1024) return;
    let offset = 0;
    let fields = 0;

    while (offset < buffer.length && fields < 1000) {
      fields += 1;
      const tag = this.readVarint(buffer, offset);
      if (!tag) return;
      offset = tag.nextOffset;
      const fieldNumber = Number(tag.value >> 3n);
      const wireType = Number(tag.value & 0x7n);
      if (fieldNumber <= 0) return;

      if (wireType === 0) {
        const value = this.readVarint(buffer, offset);
        if (!value) return;
        offset = value.nextOffset;
      } else if (wireType === 1) {
        offset += 8;
      } else if (wireType === 5) {
        offset += 4;
      } else if (wireType === 2) {
        const length = this.readVarint(buffer, offset);
        if (!length) return;
        offset = length.nextOffset;
        const byteLength = Number(length.value);
        if (!Number.isSafeInteger(byteLength) || byteLength < 0 || offset + byteLength > buffer.length) return;
        const valueBytes = buffer.subarray(offset, offset + byteLength);
        if (valueBytes.length >= 2 && valueBytes[0] === 0x1f && valueBytes[1] === 0x8b) {
          this.tryDecompress("nested-gzip", valueBytes, gunzipSync, candidates);
        }
        if (this.looksLikeProto(valueBytes)) {
          this.addNestedGzipCandidates(valueBytes, candidates, depth + 1);
        }
        offset += byteLength;
      } else {
        return;
      }
    }
  }

  private readVarint(buffer: Buffer, offset: number): { value: bigint; nextOffset: number } | null {
    let value = 0n;
    let shift = 0n;
    let nextOffset = offset;

    while (nextOffset < buffer.length && shift <= 70n) {
      const byte = buffer[nextOffset];
      value |= BigInt(byte & 0x7f) << shift;
      nextOffset += 1;
      if ((byte & 0x80) === 0) {
        return { value, nextOffset };
      }
      shift += 7n;
    }

    return null;
  }

  private looksLikeProto(buffer: Buffer): boolean {
    if (buffer.length < 2 || buffer.length > 256 * 1024) return false;
    const first = buffer[0];
    const wireType = first & 0x07;
    const fieldNumber = first >> 3;
    return fieldNumber > 0 && [0, 1, 2, 5].includes(wireType);
  }

  private looksLikeZlib(buffer: Buffer): boolean {
    if (buffer.length < 2) return false;
    const cmf = buffer[0];
    const flg = buffer[1];
    return (cmf & 0x0f) === 8 && ((cmf << 8) + flg) % 31 === 0;
  }

  private uniqueCandidates(candidates: Array<{ encoding: PayloadEncoding; buffer: Buffer }>) {
    const seen = new Set<string>();
    return candidates.filter((candidate) => {
      const key = candidate.buffer.toString("base64");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
}
