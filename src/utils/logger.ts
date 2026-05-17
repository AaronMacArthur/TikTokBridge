import pino from "pino";
import { redactSensitiveFields, redactUrl } from "./redact";

export function createLogger(name = "ttsbridge") {
  return pino({
    name,
    level: process.env.TTSBRIDGE_LOG_LEVEL || "info",
    redact: {
      paths: [
        "*.cookie",
        "*.cookies",
        "*.authorization",
        "*.Authorization",
        "*.token",
        "*.session",
        "*.sessionid",
        "*.sid_tt",
        "*.uid_tt",
        "*.passport_csrf_token"
      ],
      censor: "[redacted]"
    },
    serializers: {
      err(error: Error) {
        return {
          type: error.name,
          message: redactUrl(error.message),
          stack: process.env.TTSBRIDGE_DEBUG_STACKS && error.stack ? redactUrl(error.stack) : undefined
        };
      }
    }
  });
}

export function safeLogObject<T>(value: T): T {
  return redactSensitiveFields(value);
}
