import { z } from "zod";
import type { TTSBridgeStatus } from "./Status";

export const bridgeUserSchema = z.object({
  id: z.string().nullable().optional(),
  uniqueId: z.string().nullable().optional(),
  nickname: z.string().nullable().optional(),
  displayName: z.string().nullable().optional(),
  avatarUrl: z.string().url().nullable().optional()
});

export const bridgeBaseEventSchema = z.object({
  event: z.string(),
  type: z.string(),
  platform: z.literal("tiktok").optional(),
  source: z.literal("ttsbridge"),
  id: z.string().optional(),
  timestamp: z.number().int().positive()
});

export const bridgeChatEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("chat"),
  type: z.literal("chat"),
  platform: z.literal("tiktok"),
  id: z.string(),
  user: bridgeUserSchema,
  message: z.string().min(1),
  raw: z.object({
    frameId: z.string().optional(),
    method: z.string().optional(),
    payloadSha256: z.string().optional()
  }).optional()
});

export const bridgeGiftEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("gift"),
  type: z.literal("gift"),
  platform: z.literal("tiktok"),
  id: z.string(),
  user: bridgeUserSchema,
  gift: z.object({
    id: z.string().nullable().optional(),
    name: z.string().nullable().optional(),
    repeatCount: z.number().int().nonnegative().optional(),
    diamondCount: z.number().int().nonnegative().optional(),
    repeatEnd: z.boolean().optional()
  }),
  raw: z.object({
    frameId: z.string().optional(),
    method: z.string().optional(),
    payloadSha256: z.string().optional()
  }).optional()
});

export const bridgeFollowEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("follow"),
  type: z.literal("follow"),
  platform: z.literal("tiktok"),
  id: z.string(),
  user: bridgeUserSchema,
  message: z.string().optional(),
  raw: z.object({
    frameId: z.string().optional(),
    method: z.string().optional(),
    payloadSha256: z.string().optional()
  }).optional()
});

export const bridgeLikeEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("like"),
  type: z.literal("like"),
  platform: z.literal("tiktok"),
  id: z.string(),
  user: bridgeUserSchema.optional(),
  like: z.object({
    count: z.number().int().nonnegative().optional(),
    totalCount: z.number().int().nonnegative().optional()
  }),
  raw: z.object({
    frameId: z.string().optional(),
    method: z.string().optional(),
    payloadSha256: z.string().optional()
  }).optional()
});

export const bridgeSystemEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("system"),
  type: z.string(),
  version: z.string().optional(),
  message: z.string().optional()
});

export const bridgeStatusEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("status"),
  type: z.literal("status"),
  status: z.custom<TTSBridgeStatus>(),
  details: z.record(z.string(), z.unknown()).optional()
});

export const bridgeUnknownEventSchema = bridgeBaseEventSchema.extend({
  event: z.literal("unknown"),
  type: z.literal("unknown"),
  platform: z.literal("tiktok").optional(),
  reason: z.string().optional(),
  raw: z.record(z.string(), z.unknown()).optional()
});

export const bridgeEventSchema = z.union([
  bridgeChatEventSchema,
  bridgeGiftEventSchema,
  bridgeFollowEventSchema,
  bridgeLikeEventSchema,
  bridgeSystemEventSchema,
  bridgeStatusEventSchema,
  bridgeUnknownEventSchema
]);

export type BridgeUser = z.infer<typeof bridgeUserSchema>;
export type BridgeChatEvent = z.infer<typeof bridgeChatEventSchema>;
export type BridgeGiftEvent = z.infer<typeof bridgeGiftEventSchema>;
export type BridgeFollowEvent = z.infer<typeof bridgeFollowEventSchema>;
export type BridgeLikeEvent = z.infer<typeof bridgeLikeEventSchema>;
export type BridgeSystemEvent = z.infer<typeof bridgeSystemEventSchema>;
export type BridgeStatusEvent = z.infer<typeof bridgeStatusEventSchema>;
export type BridgeUnknownEvent = z.infer<typeof bridgeUnknownEventSchema>;
export type BridgeEvent = z.infer<typeof bridgeEventSchema>;

export function makeSystemConnectedEvent(version: string): BridgeSystemEvent {
  return {
    event: "system",
    type: "connected",
    source: "ttsbridge",
    version,
    timestamp: Date.now()
  };
}
