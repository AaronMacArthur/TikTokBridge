import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TikTokSessionStore } from "../src/auth/TikTokSessionStore";
import { ensureTTSBridgeDirs, getTTSBridgePaths } from "../src/utils/paths";

async function tempAppData() {
  return fs.mkdtemp(path.join(os.tmpdir(), "ttsbridge-test-"));
}

describe("paths and session store", () => {
  it("creates the expected app data directories", async () => {
    const appData = await tempAppData();
    const paths = getTTSBridgePaths({ appData });
    await ensureTTSBridgeDirs(paths);
    await expect(fs.stat(paths.tiktokProfile).catch((error) => error.code)).resolves.toBe("ENOENT");
    await expect(fs.stat(paths.profiles)).resolves.toMatchObject({ isDirectory: expect.any(Function) });
    await expect(fs.stat(paths.logs)).resolves.toMatchObject({ isDirectory: expect.any(Function) });
    await expect(fs.stat(paths.rawFrames)).resolves.toMatchObject({ isDirectory: expect.any(Function) });
  });

  it("logout removes only the TikTok profile directory", async () => {
    const appData = await tempAppData();
    const store = new TikTokSessionStore({ appData });
    await store.ensureReady();
    await fs.mkdir(store.paths.tiktokProfile, { recursive: true });
    await fs.writeFile(path.join(store.paths.tiktokProfile, "profile-file"), "profile");
    const unrelated = path.join(store.paths.profiles, "other");
    await fs.mkdir(unrelated, { recursive: true });
    await fs.writeFile(path.join(unrelated, "keep"), "keep");
    await store.markAuthenticated();

    expect(await store.hasSession()).toBe(true);
    await store.logout();

    await expect(fs.stat(store.paths.tiktokProfile).catch((error) => error.code)).resolves.toBe("ENOENT");
    await expect(fs.readFile(path.join(unrelated, "keep"), "utf8")).resolves.toBe("keep");
    expect(await store.hasSession()).toBe(false);
  });
});
