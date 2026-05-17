export type TTSBridgeStatus =
  | "disabled"
  | "starting"
  | "auth_required"
  | "auth_window_open"
  | "auth_success"
  | "auth_failed"
  | "opening_hidden_browser"
  | "waiting_for_live_page"
  | "waiting_for_webcast_socket"
  | "connected"
  | "receiving_frames"
  | "receiving_events"
  | "live_not_found"
  | "live_ended"
  | "session_expired"
  | "reconnecting"
  | "error"
  | "stopped";

export type BridgeStatusSnapshot = {
  version: string;
  status: TTSBridgeStatus;
  handle?: string;
  diagnosticsEnabled: boolean;
  sessionPresent: boolean;
  hiddenBrowserRunning: boolean;
  webcastSocketDetected: boolean;
  framesReceived: number;
  framesSent: number;
  chatEvents: number;
  giftEvents: number;
  followEvents: number;
  likeEvents: number;
  unknownEvents: number;
  lastFrameTime?: number;
  lastEventTime?: number;
  lastError?: string;
  recentVisibleStrings?: string[];
};
