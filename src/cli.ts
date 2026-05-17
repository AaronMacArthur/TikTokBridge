#!/usr/bin/env node
import { Command } from "commander";
import { TikTokAuthManager } from "./auth/TikTokAuthManager";
import { TikTokSessionStore } from "./auth/TikTokSessionStore";
import { BridgeHttpServer } from "./server/BridgeHttpServer";
import { FakeEventEmitter } from "./server/FakeEventEmitter";
import { HiddenTikTokCaptureBrowser } from "./capture/HiddenTikTokCaptureBrowser";
import { inspectRawFrameFile } from "./diagnostics/RawFrameInspector";
import { createLogger } from "./utils/logger";
import { redactSensitiveFields, sanitizeError } from "./utils/redact";

const VERSION = "0.1.0";
const logger = createLogger();

const program = new Command();
program
  .name("TTSBridge")
  .description("Standalone TikTok LIVE bridge for TTS Everything.")
  .version(VERSION);

program
  .command("auth")
  .description("Open a visible TikTok login window for one-time manual login.")
  .option("--timeout-ms <ms>", "manual login timeout", parseInteger)
  .action(async (options) => {
    const manager = new TikTokAuthManager();
    await manager.authenticate({ timeoutMs: options.timeoutMs });
    console.log("TikTok login verified. Login window closed.");
  });

program
  .command("start")
  .description("Start hidden TikTok LIVE capture and localhost bridge server.")
  .requiredOption("--handle <tiktok_handle>", "TikTok creator handle")
  .option("--port <port>", "localhost port", parsePort, 21213)
  .option("--headed-capture-debug", "developer-only visible capture browser for troubleshooting", false)
  .action(async (options) => {
    const server = new BridgeHttpServer({
      port: options.port,
      diagnosticsEnabled: false,
      version: VERSION
    });
    await server.start();
    logger.info({ port: server.port() }, "TTSBridge server started");

    const capture = new HiddenTikTokCaptureBrowser(server);
    await capture.start({
      handle: options.handle,
      headedCaptureDebug: Boolean(options.headedCaptureDebug)
    });

    await waitForShutdown(async () => {
      await capture.stop();
      await server.stop();
    });
  });

program
  .command("status")
  .description("Print sanitized bridge status.")
  .action(async () => {
    const store = new TikTokSessionStore();
    await store.ensureReady();
    const settings = await store.readSettings();
    const status = {
      source: "ttsbridge",
      version: VERSION,
      sessionPresent: await store.hasSession(),
      lastStatus: settings.lastStatus || null
    };
    console.log(JSON.stringify(redactSensitiveFields(status), null, 2));
  });

program
  .command("logout")
  .description("Delete the saved TikTok browser profile/session.")
  .action(async () => {
    const store = new TikTokSessionStore();
    await store.ensureReady();
    await store.logout();
    console.log("TikTok session profile removed.");
  });

program
  .command("fake")
  .description("Start localhost bridge server and emit fake TikTok chat/gift events.")
  .option("--port <port>", "localhost port", parsePort, 21213)
  .action(async (options) => {
    const server = new BridgeHttpServer({
      port: options.port,
      diagnosticsEnabled: false,
      version: VERSION
    });
    await server.start();
    const fake = new FakeEventEmitter(server.broadcaster);
    fake.start();
    logger.info({ port: server.port() }, "TTSBridge fake mode started");

    await waitForShutdown(async () => {
      fake.stop();
      await server.stop();
    });
  });

program
  .command("diagnose")
  .description("Start capture with diagnostics enabled.")
  .requiredOption("--handle <tiktok_handle>", "TikTok creator handle")
  .option("--port <port>", "localhost port", parsePort, 21213)
  .option("--save-raw", "save raw frame JSONL logs to diagnostics/raw-frames", false)
  .option("--headed-capture-debug", "developer-only visible capture browser for troubleshooting", false)
  .action(async (options) => {
    if (options.saveRaw) {
      console.warn("Raw diagnostics may include viewer usernames, chat messages, gift data, and profile image URLs.");
    }
    const server = new BridgeHttpServer({
      port: options.port,
      diagnosticsEnabled: true,
      version: VERSION
    });
    await server.start();
    const capture = new HiddenTikTokCaptureBrowser(server);
    await capture.start({
      handle: options.handle,
      diagnosticsEnabled: true,
      saveRaw: Boolean(options.saveRaw),
      headedCaptureDebug: Boolean(options.headedCaptureDebug)
    });

    await waitForShutdown(async () => {
      await capture.stop();
      await server.stop();
    });
  });

program
  .command("inspect-raw")
  .description("Inspect a local raw-frame JSONL diagnostics file without printing payloads.")
  .requiredOption("--file <path>", "raw frame JSONL file")
  .option("--limit <count>", "maximum frames to inspect", parseInteger, 100)
  .action(async (options) => {
    const summary = await inspectRawFrameFile(options.file, options.limit);
    console.log(JSON.stringify(summary, null, 2));
  });

program.exitOverride();

program.parseAsync(process.argv).catch((error) => {
  const message = sanitizeError(error);
  logger.error({ err: error }, "Command failed");
  console.error(message);
  process.exitCode = 1;
});

function parsePort(value: string): number {
  const port = parseInteger(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("Port must be an integer between 0 and 65535.");
  }
  return port;
}

function parseInteger(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new Error(`Expected an integer, got ${value}.`);
  }
  return parsed;
}

async function waitForShutdown(cleanup: () => Promise<void>): Promise<void> {
  let shuttingDown = false;
  await new Promise<void>((resolve) => {
    const stop = async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      try {
        await cleanup();
      } finally {
        resolve();
      }
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
