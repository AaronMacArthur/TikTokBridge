import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { GenericProtoInspector } from "../src/decode/GenericProtoInspector";

describe("generic protobuf inspector", () => {
  it("parses varint fields", () => {
    const inspector = new GenericProtoInspector();
    const result = inspector.inspect(Buffer.from([0x08, 0x96, 0x01]));
    expect(result.fields[0]).toMatchObject({
      fieldNumber: 1,
      wireType: 0,
      value: 150
    });
  });

  it("parses length-delimited UTF-8 strings", () => {
    const inspector = new GenericProtoInspector();
    const text = Buffer.from("hello");
    const result = inspector.inspect(Buffer.concat([Buffer.from([0x12, text.length]), text]));
    expect(result.fields[0]).toMatchObject({
      fieldNumber: 2,
      wireType: 2,
      stringValue: "hello"
    });
    expect(result.visibleStrings).toContain("hello");
  });

  it("does not crash on malformed protobuf", () => {
    const inspector = new GenericProtoInspector();
    expect(() => inspector.inspect(Buffer.from([0xff, 0xff]))).not.toThrow();
    expect(inspector.inspect(Buffer.from([0xff, 0xff])).parseErrors.length).toBeGreaterThan(0);
  });
});
