import fs from "node:fs";
import readline from "node:readline";
import type { TikTokRawWebcastFrame } from "../capture/TikTokRawFrame";
import { WebcastPayloadRouter } from "../decode/WebcastPayloadRouter";
import type { ProtoField, ProtoInspectionResult } from "../decode/GenericProtoInspector";
import { redactSensitiveFields } from "../utils/redact";

export type RawFrameInspectionSummary = {
  file: string;
  inspectedFrames: number;
  receivedFrames: number;
  sentFrames: number;
  candidateEncodings: Record<string, number>;
  likelyMethods: string[];
  visibleStrings: string[];
  parseErrors: string[];
  sampleFieldPaths: string[];
};

export async function inspectRawFrameFile(file: string, limit = 100): Promise<RawFrameInspectionSummary> {
  const router = new WebcastPayloadRouter();
  await router.initialize();

  const summary: RawFrameInspectionSummary = {
    file,
    inspectedFrames: 0,
    receivedFrames: 0,
    sentFrames: 0,
    candidateEncodings: {},
    likelyMethods: [],
    visibleStrings: [],
    parseErrors: [],
    sampleFieldPaths: []
  };

  const visibleStrings = new Set<string>();
  const likelyMethods = new Set<string>();
  const parseErrors = new Set<string>();
  const sampleFieldPaths = new Set<string>();

  const lines = readline.createInterface({
    input: fs.createReadStream(file, { encoding: "utf8" }),
    crlfDelay: Infinity
  });

  for await (const line of lines) {
    if (!line.trim()) continue;
    if (summary.inspectedFrames >= limit) break;

    const frame = JSON.parse(line) as TikTokRawWebcastFrame;
    summary.inspectedFrames += 1;
    if (frame.direction === "received") summary.receivedFrames += 1;
    if (frame.direction === "sent") summary.sentFrames += 1;

    const routed = router.route(frame);
    for (const candidate of routed.candidates) {
      summary.candidateEncodings[candidate.encoding] = (summary.candidateEncodings[candidate.encoding] || 0) + 1;
      for (const text of candidate.proto.visibleStrings) {
        const safeText = cleanVisibleString(text);
        if (!safeText) continue;
        visibleStrings.add(safeText);
        for (const method of safeText.match(/Webcast[A-Za-z]+Message/g) || []) {
          likelyMethods.add(method);
        }
      }
      for (const schema of candidate.schema) {
        likelyMethods.add(schema.typeName);
      }
      for (const error of candidate.proto.parseErrors) {
        parseErrors.add(error);
      }
      collectFieldPaths(candidate.proto, "", sampleFieldPaths);
    }
  }

  summary.visibleStrings = [...visibleStrings].slice(0, 100);
  summary.likelyMethods = [...likelyMethods].slice(0, 50);
  summary.parseErrors = [...parseErrors].slice(0, 50);
  summary.sampleFieldPaths = [...sampleFieldPaths].slice(0, 120);

  return redactSensitiveFields(summary);
}

function collectFieldPaths(result: ProtoInspectionResult, prefix: string, output: Set<string>): void {
  for (const field of result.fields.slice(0, 16)) {
    const path = prefix ? `${prefix}.${field.fieldNumber}` : String(field.fieldNumber);
    output.add(formatFieldPath(path, field));
    if (field.nested) {
      collectFieldPaths(field.nested, path, output);
    }
    if (output.size >= 120) return;
  }
}

function formatFieldPath(path: string, field: ProtoField): string {
  const parts = [`${path}:${field.wireType}`];
  if (field.byteLength !== undefined) parts.push(`len=${field.byteLength}`);
  const text = cleanVisibleString(field.stringValue || "");
  if (text) parts.push(`text="${truncate(text, 48)}"`);
  return parts.join(" ");
}

function cleanVisibleString(value: string): string | undefined {
  const text = value.trim();
  if (text.length < 2) return undefined;
  if (/^https?:\/\//i.test(text)) return undefined;
  if (/^[A-Za-z0-9+/=]{80,}$/.test(text)) return undefined;
  return truncate(text.replace(/\s+/g, " "), 160);
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}...` : value;
}
