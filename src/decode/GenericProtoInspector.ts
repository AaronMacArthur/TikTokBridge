import { Buffer } from "node:buffer";

export type ProtoField = {
  fieldNumber: number;
  wireType: number;
  offset: number;
  value?: string | number | bigint;
  stringValue?: string;
  byteLength?: number;
  nested?: ProtoInspectionResult;
};

export type ProtoInspectionResult = {
  fields: ProtoField[];
  visibleStrings: string[];
  parseErrors: string[];
};

export type ProtoInspectorOptions = {
  maxDepth?: number;
  maxBytes?: number;
  maxErrors?: number;
};

export class GenericProtoInspector {
  inspect(buffer: Buffer, options: ProtoInspectorOptions = {}): ProtoInspectionResult {
    const maxBytes = options.maxBytes ?? 128 * 1024;
    return this.parse(buffer.subarray(0, maxBytes), {
      depth: 0,
      maxDepth: options.maxDepth ?? 4,
      maxErrors: options.maxErrors ?? 20
    });
  }

  private parse(buffer: Buffer, state: { depth: number; maxDepth: number; maxErrors: number }): ProtoInspectionResult {
    const result: ProtoInspectionResult = {
      fields: [],
      visibleStrings: [],
      parseErrors: []
    };
    let offset = 0;

    while (offset < buffer.length) {
      const fieldOffset = offset;
      const tag = this.readVarint(buffer, offset);
      if (!tag) {
        this.addError(result, "Could not read field tag.", state.maxErrors);
        break;
      }
      offset = tag.nextOffset;
      const fieldNumber = Number(tag.value >> 3n);
      const wireType = Number(tag.value & 0x7n);
      if (fieldNumber <= 0) {
        this.addError(result, `Invalid field number ${fieldNumber}.`, state.maxErrors);
        break;
      }

      const field: ProtoField = { fieldNumber, wireType, offset: fieldOffset };

      if (wireType === 0) {
        const value = this.readVarint(buffer, offset);
        if (!value) {
          this.addError(result, "Malformed varint value.", state.maxErrors);
          break;
        }
        offset = value.nextOffset;
        field.value = value.value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value.value) : value.value;
      } else if (wireType === 1) {
        if (offset + 8 > buffer.length) {
          this.addError(result, "Truncated fixed64 field.", state.maxErrors);
          break;
        }
        field.value = buffer.readBigUInt64LE(offset);
        offset += 8;
      } else if (wireType === 2) {
        const length = this.readVarint(buffer, offset);
        if (!length) {
          this.addError(result, "Malformed length-delimited length.", state.maxErrors);
          break;
        }
        offset = length.nextOffset;
        const byteLength = Number(length.value);
        if (!Number.isSafeInteger(byteLength) || byteLength < 0 || offset + byteLength > buffer.length) {
          this.addError(result, "Truncated length-delimited field.", state.maxErrors);
          break;
        }
        const valueBytes = buffer.subarray(offset, offset + byteLength);
        field.byteLength = byteLength;
        const stringValue = this.extractVisibleString(valueBytes);
        if (stringValue) {
          field.stringValue = stringValue;
          result.visibleStrings.push(stringValue);
        }
        if (state.depth < state.maxDepth && this.looksLikeProto(valueBytes)) {
          const nested = this.parse(valueBytes, {
            ...state,
            depth: state.depth + 1
          });
          if (nested.fields.length > 0) {
            field.nested = nested;
            result.visibleStrings.push(...nested.visibleStrings);
            result.parseErrors.push(...nested.parseErrors.slice(0, Math.max(0, state.maxErrors - result.parseErrors.length)));
          }
        }
        offset += byteLength;
      } else if (wireType === 5) {
        if (offset + 4 > buffer.length) {
          this.addError(result, "Truncated fixed32 field.", state.maxErrors);
          break;
        }
        field.value = buffer.readUInt32LE(offset);
        offset += 4;
      } else {
        this.addError(result, `Unsupported wire type ${wireType}.`, state.maxErrors);
        break;
      }

      result.fields.push(field);
      if (result.parseErrors.length >= state.maxErrors) break;
    }

    result.visibleStrings = [...new Set(result.visibleStrings)];
    return result;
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

  private extractVisibleString(buffer: Buffer): string | undefined {
    if (buffer.length === 0) return undefined;
    const text = buffer.toString("utf8");
    if (Buffer.from(text, "utf8").length !== buffer.length) return undefined;
    const printable = text.replace(/[\t\r\n]/g, "");
    if (printable.length < 2) return undefined;
    const visible = [...printable].filter((char) => char >= " " && char !== "\u007f").length;
    if (visible / printable.length < 0.85) return undefined;
    return text;
  }

  private looksLikeProto(buffer: Buffer): boolean {
    if (buffer.length < 2 || buffer.length > 64 * 1024) return false;
    const first = buffer[0];
    const wireType = first & 0x07;
    const fieldNumber = first >> 3;
    return fieldNumber > 0 && [0, 1, 2, 5].includes(wireType);
  }

  private addError(result: ProtoInspectionResult, message: string, maxErrors: number): void {
    if (result.parseErrors.length < maxErrors) {
      result.parseErrors.push(message);
    }
  }
}
