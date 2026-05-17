import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { BridgeHttpServer } from "../src/server/BridgeHttpServer";
import { FakeEventEmitter } from "../src/server/FakeEventEmitter";

describe("bridge server", () => {
  it("serves health, status, and websocket connected event", async () => {
    const server = new BridgeHttpServer({ port: 0, version: "0.1.0" });
    const port = await server.start();
    try {
      const health = await fetch(`http://127.0.0.1:${port}/health`).then((response) => response.json());
      expect(health).toMatchObject({ ok: true, source: "ttsbridge" });

      const status = await fetch(`http://127.0.0.1:${port}/status`).then((response) => response.json());
      expect(status).toMatchObject({ version: "0.1.0" });

      const first = await new Promise<Record<string, unknown>>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/`);
        ws.once("message", (data) => {
          ws.close();
          resolve(JSON.parse(String(data)));
        });
        ws.once("error", reject);
      });
      expect(first).toMatchObject({
        event: "system",
        type: "connected",
        source: "ttsbridge",
        version: "0.1.0"
      });
    } finally {
      await server.stop();
    }
  });

  it("fake mode emits chat, gift, follow, and like events", async () => {
    const server = new BridgeHttpServer({ port: 0, version: "0.1.0" });
    const port = await server.start();
    const fake = new FakeEventEmitter(server.broadcaster);
    try {
      const received = await new Promise<Array<Record<string, unknown>>>((resolve, reject) => {
        const events: Array<Record<string, unknown>> = [];
        const ws = new WebSocket(`ws://127.0.0.1:${port}/tiktok/events`);
        ws.on("message", (data) => {
          events.push(JSON.parse(String(data)));
          if (
            events.some((event) => event.event === "chat")
            && events.some((event) => event.event === "gift")
            && events.some((event) => event.event === "follow")
            && events.some((event) => event.event === "like")
          ) {
            ws.close();
            resolve(events);
          }
        });
        ws.once("open", () => {
          fake.emitOne();
          fake.emitOne();
          fake.emitOne();
        });
        ws.once("error", reject);
      });

      expect(received.some((event) => event.event === "chat")).toBe(true);
      expect(received.some((event) => event.event === "gift")).toBe(true);
      expect(received.some((event) => event.event === "follow")).toBe(true);
      expect(received.some((event) => event.event === "like")).toBe(true);
    } finally {
      fake.stop();
      await server.stop();
    }
  });
});
