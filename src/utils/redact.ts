const SENSITIVE_KEY_PARTS = [
  "token",
  "session",
  "cookie",
  "csrf",
  "verify",
  "signature",
  "bogus",
  "fp",
  "mstoken",
  "x-bogus",
  "verifyfp",
  "s_v_web_id",
  "sessionid",
  "sid_tt",
  "uid_tt",
  "passport_csrf_token"
];

const REDACTED = "[redacted]";
const SAFE_STATUS_KEYS = new Set([
  "sessionpresent",
  "hassession",
  "hassavedsession",
  "hasauthenticatedprofile"
]);

export function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  if (SAFE_STATUS_KEYS.has(normalized)) return false;
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part.toLowerCase()));
}

export function redactUrl(value: string): string {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      url.searchParams.set(key, REDACTED);
    }
    if (url.username) url.username = REDACTED;
    if (url.password) url.password = REDACTED;
    return url.toString();
  } catch {
    return value.replace(/([?&][^=]*?(token|session|cookie|csrf|verify|signature|bogus|fp|msToken|X-Bogus|verifyFp|s_v_web_id|sessionid|sid_tt|uid_tt|passport_csrf_token)[^=]*=)[^&\s]+/gi, `$1${REDACTED}`);
  }
}

export function redactSensitiveFields<T>(input: T): T {
  if (input === null || input === undefined) return input;
  if (typeof input === "string") {
    return redactUrl(input) as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveFields(item)) as T;
  }
  if (typeof input === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (isSensitiveKey(key)) {
        output[key] = REDACTED;
      } else if (key.toLowerCase().includes("url") && typeof value === "string") {
        output[key] = redactUrl(value);
      } else if (key.toLowerCase() === "headers") {
        output[key] = redactHeaders(value);
      } else {
        output[key] = redactSensitiveFields(value);
      }
    }
    return output as T;
  }
  return input;
}

function redactHeaders(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  const output: Record<string, unknown> = {};
  for (const [key, headerValue] of Object.entries(value as Record<string, unknown>)) {
    const lowered = key.toLowerCase();
    if (lowered === "cookie" || lowered === "authorization" || isSensitiveKey(key)) {
      output[key] = REDACTED;
    } else {
      output[key] = redactSensitiveFields(headerValue);
    }
  }
  return output;
}

export function sanitizeError(error: unknown): string {
  if (error instanceof Error) {
    return redactUrl(error.message);
  }
  return redactUrl(String(error));
}
