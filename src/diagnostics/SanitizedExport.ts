import type { BridgeStatusSnapshot } from "../types/Status";
import { redactSensitiveFields } from "../utils/redact";

export function createSanitizedDiagnosticsExport(status: BridgeStatusSnapshot): Record<string, unknown> {
  return redactSensitiveFields({
    ...status,
    exportedAt: Date.now()
  });
}
