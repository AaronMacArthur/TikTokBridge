import fs from "node:fs/promises";
import path from "node:path";
import type { TTSBridgeStatus } from "../types/Status";
import { assertInside, ensureTTSBridgeDirs, getTTSBridgePaths, type PathOptions, type TTSBridgePaths } from "../utils/paths";

export type TTSBridgeSettings = {
  version: 1;
  session: {
    hasAuthenticatedProfile: boolean;
    lastVerifiedAt?: number;
  };
  lastStatus?: {
    status: TTSBridgeStatus;
    updatedAt: number;
    handle?: string;
    lastError?: string;
  };
};

const DEFAULT_SETTINGS: TTSBridgeSettings = {
  version: 1,
  session: {
    hasAuthenticatedProfile: false
  }
};

export class TikTokSessionStore {
  readonly paths: TTSBridgePaths;

  constructor(options: PathOptions = {}) {
    this.paths = getTTSBridgePaths(options);
  }

  async ensureReady(): Promise<void> {
    await ensureTTSBridgeDirs(this.paths);
    const settings = await this.readSettings();
    await this.writeSettings(settings);
  }

  async readSettings(): Promise<TTSBridgeSettings> {
    try {
      const raw = await fs.readFile(this.paths.settingsFile, "utf8");
      return {
        ...DEFAULT_SETTINGS,
        ...JSON.parse(raw)
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return structuredClone(DEFAULT_SETTINGS);
      }
      throw error;
    }
  }

  async writeSettings(settings: TTSBridgeSettings): Promise<void> {
    await fs.mkdir(path.dirname(this.paths.settingsFile), { recursive: true });
    await fs.writeFile(this.paths.settingsFile, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  }

  async markAuthenticated(): Promise<void> {
    const settings = await this.readSettings();
    settings.session = {
      hasAuthenticatedProfile: true,
      lastVerifiedAt: Date.now()
    };
    await this.writeSettings(settings);
  }

  async markLoggedOut(): Promise<void> {
    const settings = await this.readSettings();
    settings.session = {
      hasAuthenticatedProfile: false
    };
    await this.writeSettings(settings);
  }

  async updateStatus(status: TTSBridgeStatus, details: { handle?: string; lastError?: string } = {}): Promise<void> {
    const settings = await this.readSettings();
    settings.lastStatus = {
      status,
      updatedAt: Date.now(),
      handle: details.handle,
      lastError: details.lastError
    };
    await this.writeSettings(settings);
  }

  async hasSession(): Promise<boolean> {
    const settings = await this.readSettings();
    if (!settings.session.hasAuthenticatedProfile) return false;
    try {
      const stat = await fs.stat(this.paths.tiktokProfile);
      return stat.isDirectory();
    } catch {
      return false;
    }
  }

  async logout(): Promise<void> {
    assertInside(this.paths.profiles, this.paths.tiktokProfile);
    await fs.rm(this.paths.tiktokProfile, { recursive: true, force: true });
    await this.markLoggedOut();
  }
}
