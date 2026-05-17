# TTSBridge Handoff For TTS Everything

This document describes how TTS Everything should bundle, launch, monitor, and consume TTSBridge.

TTSBridge is a standalone TikTok LIVE bridge. TTS Everything should treat it as a local helper process that owns TikTok login/session/capture details and exposes a simple localhost event stream.

## Responsibilities

TTSBridge owns:

- TikTok manual login through TikTok's real website.
- The saved local TikTok browser profile.
- Hidden/headless TikTok LIVE capture.
- TikTok LIVE WebSocket/Webcast frame capture.
- Webcast payload routing/normalization.
- Localhost WebSocket and HTTP status endpoints.

TTS Everything owns:

- UI buttons/settings for TikTok enable/login/logout.
- Starting and stopping the TTSBridge process.
- Connecting to the localhost WebSocket.
- Routing normalized events into existing TTS Everything queues.
- Showing bridge status and user-facing error messages.

TTS Everything should not know about TikTok cookies, Webcast internals, Playwright contexts, raw frames, protobufs, or TikTok browser profile contents.

## What To Bundle

Bundle:

```text
dist\TTSBridge.exe
```

TTSBridge also requires Playwright Chromium to be available. During development it is installed with:

```powershell
npm.cmd run install:browsers
```

For production packaging, the TTS Everything installer should provision the Playwright browser cache or run the equivalent browser installation step during setup.

## Runtime Data Location

TTSBridge stores runtime data here:

```text
%APPDATA%\TTS Everything\TTSBridge\
```

Important children:

```text
profiles\tiktok\
logs\
diagnostics\
diagnostics\raw-frames\
settings.json
```

Do not read, copy, expose, or upload `profiles\tiktok`. It contains browser profile/session data managed by Playwright and Chromium.

## Process Commands

### Manual TikTok Login

Run when the user clicks "Log in to TikTok" or "Connect TikTok":

```powershell
TTSBridge.exe auth
```

Behavior:

- Opens a visible Chromium login window.
- User logs into TikTok manually on TikTok's real website.
- Google/Apple/Facebook login redirects are allowed.
- TTSBridge verifies the saved TikTok session.
- TTSBridge closes the visible login window.
- TTSBridge exits.

TTS Everything should wait for the process to exit and then refresh bridge/session status.

Never collect TikTok credentials in TTS Everything. Never build a custom TikTok login form.

### Start Live Capture

Run when TikTok is enabled for a stream:

```powershell
TTSBridge.exe start --handle <tiktok_handle> --port 21213
```

Examples:

```powershell
TTSBridge.exe start --handle creator_handle --port 21213
TTSBridge.exe start --handle @creator_handle --port 21213
```

Behavior:

- Starts HTTP and WebSocket server on `127.0.0.1:<port>`.
- Uses the saved TikTok browser profile.
- Opens `https://www.tiktok.com/@<handle>/live` in a hidden/headless browser.
- Captures TikTok LIVE WebSocket/Webcast frames.
- Emits normalized events over localhost WebSocket.
- Stays running until TTS Everything stops it or the process exits.

The capture browser must stay hidden. TTS Everything should not request headed capture in normal use.

### Fake Integration Mode

Run when testing TTS Everything integration without TikTok:

```powershell
TTSBridge.exe fake --port 21213
```

Fake mode emits:

```text
system
status
chat
gift
follow
like
```

Use this to verify TTS Everything queue routing before real TikTok capture is involved.

### Logout

Run when the user disconnects TikTok:

```powershell
TTSBridge.exe logout
```

Behavior:

- Deletes only TTSBridge's saved TikTok browser profile.
- Updates local settings to mark the session logged out.
- Does not touch unrelated TTS Everything app data.

### Status

Run for a quick saved-session check:

```powershell
TTSBridge.exe status
```

This prints sanitized JSON only. It never prints cookies, tokens, passwords, or unredacted TikTok WebSocket URLs.

### Diagnostics

Developer/support mode only:

```powershell
TTSBridge.exe diagnose --handle <tiktok_handle> --port 21213 --save-raw
```

Raw diagnostics are opt-in only. Raw logs may include viewer usernames, chat messages, gift data, and profile image URLs.

Normal TTS Everything operation should use `start`, not `diagnose`.

## Recommended TTS Everything Lifecycle

### On TikTok Login Button

1. Stop any running TTSBridge process.
2. Run `TTSBridge.exe auth`.
3. Wait for process exit.
4. If exit code is `0`, show TikTok as connected.
5. If non-zero, show the sanitized process error.

### On TikTok Enable

1. Read the TikTok handle from TTS Everything settings.
2. Start `TTSBridge.exe start --handle <handle> --port 21213`.
3. Wait for `/health` to return `ok`.
4. Connect to `ws://127.0.0.1:21213/`.
5. Route incoming events by `event`.
6. Keep the process alive while TikTok is enabled.

### On TikTok Disable Or App Exit

1. Close the WebSocket.
2. Stop the TTSBridge process.
3. If graceful stop times out, kill only the TTSBridge child process started by TTS Everything.

### On TikTok Logout

1. Stop any running TTSBridge process.
2. Run `TTSBridge.exe logout`.
3. Update UI to disconnected.

## Localhost API

TTSBridge binds only to:

```text
127.0.0.1
```

Default port:

```text
21213
```

WebSocket endpoints:

```text
ws://127.0.0.1:21213/
ws://127.0.0.1:21213/tiktok/events
```

HTTP endpoints:

```text
GET http://127.0.0.1:21213/health
GET http://127.0.0.1:21213/status
GET http://127.0.0.1:21213/events/recent?limit=100
GET http://127.0.0.1:21213/stats
```

Diagnostics endpoint, only when started with `diagnose`:

```text
GET http://127.0.0.1:21213/diagnostics
```

## Startup Readiness

Recommended readiness check:

```text
GET /health
```

Expected:

```json
{
  "ok": true,
  "source": "ttsbridge",
  "version": "0.1.0"
}
```

Then connect to the WebSocket.

On every WebSocket connection, TTSBridge sends:

1. A `system` connected event.
2. The current sanitized `status` event.
3. Live events as they arrive.

## Event Routing

Use `event` as the primary discriminator.

```text
system  -> connection/system event
status  -> connection UI/status state
chat    -> existing TikTok chat handling
gift    -> existing Gifts/Donos handling
follow  -> follower alert/TTS handling
like    -> like alert/TTS handling
unknown -> ignore for user speech; diagnostics only
```

Do not route `unknown` as chat.

## Common Event Fields

Most events include:

```json
{
  "event": "chat",
  "type": "chat",
  "platform": "tiktok",
  "source": "ttsbridge",
  "id": "evt_...",
  "timestamp": 1710000000000
}
```

`timestamp` is Unix epoch milliseconds.

`source` is always:

```text
ttsbridge
```

`platform` is:

```text
tiktok
```

## User Object

User fields are best-effort:

```json
{
  "id": null,
  "uniqueId": "viewer123",
  "nickname": "Viewer Name",
  "displayName": "Viewer Name",
  "avatarUrl": "https://..."
}
```

TTS Everything should prefer display names in this order:

```text
displayName
nickname
uniqueId
id
"TikTok Viewer"
```

Avatar URLs are sanitized. Query strings are removed when possible.

## Chat Event

Example:

```json
{
  "event": "chat",
  "type": "chat",
  "platform": "tiktok",
  "source": "ttsbridge",
  "id": "evt_...",
  "timestamp": 1710000000000,
  "user": {
    "id": null,
    "uniqueId": "viewer123",
    "nickname": "Viewer Name",
    "displayName": "Viewer Name",
    "avatarUrl": null
  },
  "message": "hello",
  "raw": {
    "frameId": "frame_...",
    "method": "WebcastChatMessage",
    "payloadSha256": "..."
  }
}
```

TTS Everything route:

```text
existing TikTok chat handling -> shared TTS queue
```

## Gift Event

Example:

```json
{
  "event": "gift",
  "type": "gift",
  "platform": "tiktok",
  "source": "ttsbridge",
  "id": "evt_...",
  "timestamp": 1710000000000,
  "user": {
    "uniqueId": "viewer123",
    "displayName": "Viewer Name"
  },
  "gift": {
    "id": "5655",
    "name": "Rose",
    "repeatCount": 1,
    "diamondCount": 1,
    "repeatEnd": true
  },
  "raw": {
    "frameId": "frame_...",
    "method": "WebcastGiftMessage",
    "payloadSha256": "..."
  }
}
```

TTS Everything route:

```text
existing Gifts/Donos handling
```

Notes:

- `repeatCount` is the TikTok streak/repeat count when available.
- `repeatEnd` is `true` when TTSBridge believes the gift event is final enough to emit.
- TTSBridge debounces gift streaks to avoid treating every partial update as a final donation.

## Follow Event

Example:

```json
{
  "event": "follow",
  "type": "follow",
  "platform": "tiktok",
  "source": "ttsbridge",
  "id": "evt_...",
  "timestamp": 1710000000000,
  "user": {
    "uniqueId": "viewer123",
    "displayName": "Viewer Name"
  },
  "message": "Viewer Name followed the LIVE creator",
  "raw": {
    "frameId": "frame_...",
    "method": "WebcastSocialMessage",
    "payloadSha256": "..."
  }
}
```

TTS Everything route:

```text
follower alert/TTS handling
```

## Like Event

Example:

```json
{
  "event": "like",
  "type": "like",
  "platform": "tiktok",
  "source": "ttsbridge",
  "id": "evt_...",
  "timestamp": 1710000000000,
  "user": {
    "uniqueId": "viewer123",
    "displayName": "Viewer Name"
  },
  "like": {
    "count": 1,
    "totalCount": 250
  },
  "raw": {
    "frameId": "frame_...",
    "method": "WebcastLikeMessage",
    "payloadSha256": "..."
  }
}
```

TTS Everything route:

```text
like alert/TTS handling, if enabled
```

Notes:

- `count` is the like increment for the event when available.
- `totalCount` is TikTok's total/current like count when available.
- Like events can be frequent, so TTS Everything should keep them behind a user setting or throttle them if spoken.

## Status Event

Example:

```json
{
  "event": "status",
  "type": "status",
  "source": "ttsbridge",
  "status": "receiving_events",
  "timestamp": 1710000000000,
  "details": {
    "handle": "creator",
    "diagnosticsEnabled": false,
    "sessionPresent": true,
    "hiddenBrowserRunning": true,
    "webcastSocketDetected": true,
    "framesReceived": 123,
    "framesSent": 16,
    "chatEvents": 10,
    "giftEvents": 2,
    "followEvents": 1,
    "likeEvents": 20,
    "unknownEvents": 4
  }
}
```

Important status values:

```text
starting
auth_required
opening_hidden_browser
waiting_for_live_page
waiting_for_webcast_socket
connected
receiving_frames
receiving_events
live_not_found
session_expired
reconnecting
error
stopped
```

Recommended UI behavior:

```text
auth_required/session_expired -> show "TikTok session expired. Please run TikTok login again."
live_not_found               -> show "TikTok LIVE was not found for this handle."
waiting_for_webcast_socket   -> show connecting/spinner state
connected/receiving_events   -> show connected
error                        -> show details.message or details.lastError when present
stopped                      -> show disconnected
```

## System Event

First event after WebSocket connect:

```json
{
  "event": "system",
  "type": "connected",
  "source": "ttsbridge",
  "version": "0.1.0",
  "timestamp": 1710000000000
}
```

TTS Everything can use this to confirm that the WebSocket is connected to TTSBridge.

## Unknown Events

Unknown events may appear when diagnostics or future decoders encounter unsupported TikTok messages.

TTS Everything should:

- Not speak unknown events.
- Not route unknown events as chat.
- Optionally count them for diagnostics.

## Security And Privacy Boundaries

TTS Everything must not:

- Ask for a TikTok password.
- Store TikTok credentials.
- Read, copy, or upload the TTSBridge browser profile.
- Print cookies, tokens, sessions, auth headers, or raw WebSocket URLs.
- Enable raw diagnostics in normal user flows.
- Open a visible capture browser during normal streaming.

TTSBridge normal `start` mode does not save raw frame logs.

## Failure Handling

### TTSBridge Process Fails To Start

Show:

```text
TikTok bridge failed to start.
```

Also surface the sanitized stderr line if available.

### Port Already In Use

TTS Everything can either:

- Stop the existing child process it owns and retry.
- Pick a free local port and pass that port to both TTSBridge and the WebSocket client.

Do not bind TTSBridge to `0.0.0.0`.

### Session Expired

Status:

```text
session_expired
```

Show:

```text
TikTok session expired. Please run TikTok login again.
```

Then run `TTSBridge.exe auth` only after the user chooses to log in again.

### Login Required

Status:

```text
auth_required
```

Show:

```text
TikTok login required.
```

Run `TTSBridge.exe auth` when the user clicks the login button.

## Minimal Integration Pseudocode

```ts
startProcess("TTSBridge.exe", ["start", "--handle", handle, "--port", "21213"]);
await waitForHealth("http://127.0.0.1:21213/health");

const socket = new WebSocket("ws://127.0.0.1:21213/");
socket.onmessage = (message) => {
  const event = JSON.parse(message.data);

  switch (event.event) {
    case "chat":
      routeTikTokChat(event);
      break;
    case "gift":
      routeTikTokGift(event);
      break;
    case "follow":
      routeTikTokFollow(event);
      break;
    case "like":
      routeTikTokLike(event);
      break;
    case "status":
      updateTikTokBridgeStatus(event.status, event.details);
      break;
    case "system":
      markTikTokBridgeConnected(event.version);
      break;
    default:
      ignoreForSpeech(event);
      break;
  }
};
```

## Development Test

Start fake mode:

```powershell
TTSBridge.exe fake --port 21213
```

Connect TTS Everything to:

```text
ws://127.0.0.1:21213/
```

Expected events:

```text
system
status
chat
gift
follow
like
```

This is the recommended first integration test before using real TikTok LIVE.

## Current Verified Behavior

Verified locally:

- `auth` opens a visible TikTok login window and closes it after verified login.
- Google login flow works because TikTok session verification waits for the TikTok session after redirect.
- `start` runs the capture browser hidden/headless.
- Real TikTok LIVE chat emits `chat`.
- Real TikTok LIVE Rose gifts emit `gift`.
- Real TikTok LIVE follows emit `follow`.
- Fake mode emits `chat`, `gift`, `follow`, and `like`.
- New WebSocket clients receive `system` and current `status` immediately.
- Unit/integration tests pass.
