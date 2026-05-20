import http from "node:http";
import { URL } from "node:url";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { DiagnosticsStore } from "../diagnostics/DiagnosticsStore";
import { createSanitizedDiagnosticsExport } from "../diagnostics/SanitizedExport";
import { EventBroadcaster } from "./EventBroadcaster";
import { redactSensitiveFields } from "../utils/redact";

export type BridgeHttpServerOptions = {
  port: number;
  host?: "127.0.0.1";
  diagnosticsEnabled?: boolean;
  version?: string;
  diagnostics?: DiagnosticsStore;
};

export class BridgeHttpServer {
  readonly diagnostics: DiagnosticsStore;
  readonly broadcaster: EventBroadcaster;
  private readonly server: http.Server;
  private readonly wss = new WebSocketServer({ noServer: true });
  private boundPort = 0;

  constructor(private readonly options: BridgeHttpServerOptions) {
    this.diagnostics = options.diagnostics ?? new DiagnosticsStore({
      version: options.version ?? "0.1.4",
      diagnosticsEnabled: Boolean(options.diagnosticsEnabled)
    });
    this.broadcaster = new EventBroadcaster(options.version ?? "0.1.4", this.diagnostics);

    this.server = http.createServer((request, response) => {
      this.handleRequest(request, response).catch((error) => {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ ok: false, error: String(error?.message || error) }));
      });
    });

    this.server.on("upgrade", (request, socket, head) => {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (url.pathname !== "/" && url.pathname !== "/tiktok/events") {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(request, socket, head, (ws) => {
        this.broadcaster.addClient(ws);
      });
    });
  }

  async start(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this.server.once("error", reject);
      this.server.listen(this.options.port, this.options.host ?? "127.0.0.1", () => {
        this.server.off("error", reject);
        const address = this.server.address() as AddressInfo;
        this.boundPort = address.port;
        resolve();
      });
    });
    return this.boundPort;
  }

  async stop(): Promise<void> {
    for (const client of this.wss.clients) {
      client.close();
    }
    await new Promise<void>((resolve) => this.wss.close(() => resolve()));
    await new Promise<void>((resolve, reject) => {
      this.server.close((error) => error ? reject(error) : resolve());
    });
  }

  port(): number {
    return this.boundPort;
  }

  private async handleRequest(request: http.IncomingMessage, response: http.ServerResponse): Promise<void> {
    const url = new URL(request.url || "/", `http://${request.headers.host || "127.0.0.1"}`);
    const json = (statusCode: number, payload: unknown) => {
      response.writeHead(statusCode, {
        "content-type": "application/json",
        "cache-control": "no-store"
      });
      response.end(JSON.stringify(redactSensitiveFields(payload)));
    };

    if (request.method !== "GET") {
      json(405, { ok: false, error: "method_not_allowed" });
      return;
    }

    if (url.pathname === "/health") {
      json(200, { ok: true, source: "ttsbridge", version: this.diagnostics.get().version });
      return;
    }

    if (url.pathname === "/status") {
      json(200, this.diagnostics.get());
      return;
    }

    if (url.pathname === "/events/recent") {
      const limit = Number(url.searchParams.get("limit") || "100");
      json(200, { events: this.broadcaster.recentEvents(Number.isFinite(limit) ? limit : 100) });
      return;
    }

    if (url.pathname === "/stats") {
      json(200, this.broadcaster.stats());
      return;
    }

    if (url.pathname === "/diagnostics") {
      if (!this.options.diagnosticsEnabled) {
        json(404, { ok: false, error: "diagnostics_disabled" });
        return;
      }
      json(200, createSanitizedDiagnosticsExport(this.diagnostics.get()));
      return;
    }

    json(404, { ok: false, error: "not_found" });
  }
}
