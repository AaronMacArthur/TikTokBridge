import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { TikTokRawWebcastFrame } from "../capture/TikTokRawFrame";
import { getTTSBridgePaths, type PathOptions } from "../utils/paths";

export class RawFrameLogger {
  private stream?: fs.WriteStream;

  constructor(
    private readonly enabled: boolean,
    private readonly options: PathOptions = {}
  ) {}

  async start(): Promise<void> {
    if (!this.enabled) return;
    const paths = getTTSBridgePaths(this.options);
    await fsp.mkdir(paths.rawFrames, { recursive: true });
    const file = path.join(paths.rawFrames, `raw-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
    this.stream = fs.createWriteStream(file, { flags: "a", encoding: "utf8" });
  }

  write(frame: TikTokRawWebcastFrame): void {
    if (!this.enabled || !this.stream) return;
    this.stream.write(`${JSON.stringify(frame)}\n`);
  }

  async stop(): Promise<void> {
    if (!this.stream) return;
    await new Promise<void>((resolve) => {
      this.stream?.end(() => resolve());
    });
    this.stream = undefined;
  }
}
