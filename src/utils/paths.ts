import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

export type TTSBridgePaths = {
  root: string;
  profiles: string;
  tiktokProfile: string;
  logs: string;
  diagnostics: string;
  rawFrames: string;
  settingsFile: string;
};

export type PathOptions = {
  appData?: string;
};

export function getAppDataRoot(options: PathOptions = {}): string {
  return options.appData
    || process.env.APPDATA
    || path.join(os.homedir(), "AppData", "Roaming");
}

export function getTTSBridgePaths(options: PathOptions = {}): TTSBridgePaths {
  const root = path.join(getAppDataRoot(options), "TTS Everything", "TTSBridge");
  return {
    root,
    profiles: path.join(root, "profiles"),
    tiktokProfile: path.join(root, "profiles", "tiktok"),
    logs: path.join(root, "logs"),
    diagnostics: path.join(root, "diagnostics"),
    rawFrames: path.join(root, "diagnostics", "raw-frames"),
    settingsFile: path.join(root, "settings.json")
  };
}

export async function ensureTTSBridgeDirs(paths = getTTSBridgePaths()): Promise<void> {
  await Promise.all([
    fs.mkdir(paths.profiles, { recursive: true }),
    fs.mkdir(paths.logs, { recursive: true }),
    fs.mkdir(paths.diagnostics, { recursive: true }),
    fs.mkdir(paths.rawFrames, { recursive: true })
  ]);
}

export function assertInside(parent: string, target: string): void {
  const resolvedParent = path.resolve(parent);
  const resolvedTarget = path.resolve(target);
  const relative = path.relative(resolvedParent, resolvedTarget);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Refusing to operate outside ${resolvedParent}`);
  }
}
