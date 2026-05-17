# Security Policy

TTSBridge is a local TikTok LIVE bridge. It must not collect TikTok credentials, print cookies or session tokens, or expose unredacted TikTok WebSocket URLs.

## Runtime Data

Runtime browser/session data is stored locally under:

```text
%APPDATA%\TTS Everything\TTSBridge\
```

Do not upload browser profile contents, raw frame logs, or diagnostics that may contain usernames, chat messages, gift data, or profile image URLs.

## Diagnostics

Raw frame logging is off by default and should only be enabled with:

```powershell
TTSBridge.exe diagnose --handle <handle> --save-raw
```

Normal use should run:

```powershell
TTSBridge.exe start --handle <handle> --port 21213
```

## Reporting

If you find a security issue, report it privately to the repository owner instead of opening a public issue with sensitive details.
