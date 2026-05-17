import fs from "node:fs/promises";
import path from "node:path";
import protobuf from "protobufjs";

export type SchemaDecodeResult = {
  typeName: string;
  object: unknown;
};

export class SchemaDecoder {
  private root?: protobuf.Root;
  private messageTypes: protobuf.Type[] = [];

  constructor(private readonly protoDir = path.resolve(process.cwd(), "proto")) {}

  async load(): Promise<void> {
    let files: string[] = [];
    try {
      const entries = await fs.readdir(this.protoDir, { withFileTypes: true });
      files = entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".proto"))
        .map((entry) => path.join(this.protoDir, entry.name));
    } catch {
      this.root = undefined;
      this.messageTypes = [];
      return;
    }

    if (files.length === 0) {
      this.root = undefined;
      this.messageTypes = [];
      return;
    }

    this.root = await protobuf.load(files);
    this.messageTypes = [];
    this.root.nestedArray.forEach((namespace) => this.collectTypes(namespace));
  }

  decode(buffer: Buffer): SchemaDecodeResult[] {
    if (!this.root || this.messageTypes.length === 0) return [];
    const results: SchemaDecodeResult[] = [];
    for (const type of this.messageTypes) {
      try {
        const decoded = type.decode(buffer);
        const object = type.toObject(decoded, {
          longs: String,
          enums: String,
          bytes: String,
          defaults: false
        });
        if (Object.keys(object).length > 0) {
          results.push({ typeName: type.fullName.replace(/^\./, ""), object });
        }
      } catch {
        // Partial schema decode is best-effort.
      }
    }
    return results.slice(0, 5);
  }

  private collectTypes(reflection: protobuf.ReflectionObject): void {
    if (reflection instanceof protobuf.Type) {
      this.messageTypes.push(reflection);
    }
    if ("nestedArray" in reflection) {
      for (const child of reflection.nestedArray as protobuf.ReflectionObject[]) {
        this.collectTypes(child);
      }
    }
  }
}
