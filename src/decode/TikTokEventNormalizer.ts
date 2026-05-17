import { createHash } from "node:crypto";
import type { RoutedPayload } from "./WebcastPayloadRouter";
import type { ProtoField, ProtoInspectionResult } from "./GenericProtoInspector";
import type { BridgeChatEvent, BridgeEvent, BridgeFollowEvent, BridgeGiftEvent, BridgeLikeEvent, BridgeUnknownEvent, BridgeUser } from "../types/BridgeEvents";
import type { DecodedTikTokMessage } from "../types/TikTokEvents";

export class TikTokEventNormalizer {
  normalizeRoutedPayload(payload: RoutedPayload): BridgeEvent[] {
    const events: BridgeEvent[] = [];
    for (const candidate of payload.candidates) {
      if (candidate.json) {
        const event = this.normalizeDecoded({
          method: this.extractMethod(candidate.json),
          payload: candidate.json,
          frameId: payload.frame.id,
          payloadSha256: payload.frame.sha256,
          visibleStrings: candidate.proto.visibleStrings
        });
        if (event.event !== "unknown") events.push(event);
      }

      for (const schema of candidate.schema) {
        const event = this.normalizeDecoded({
          method: schema.typeName,
          payload: schema.object,
          frameId: payload.frame.id,
          payloadSha256: payload.frame.sha256,
          visibleStrings: candidate.proto.visibleStrings
        });
        if (event.event !== "unknown") events.push(event);
      }

      events.push(...this.normalizeGenericProto(candidate.proto, payload.frame.id, payload.frame.sha256));
    }

    if (events.length > 0) return events;
    return [this.unknown(payload)];
  }

  normalizeDecoded(message: DecodedTikTokMessage): BridgeEvent {
    const method = message.method || "";
    const payload = this.asObject(message.payload);
    if (this.isChatMethod(method)) {
      const text = this.pickString(payload, ["comment", "content", "message", "text"]);
      const user = this.pickUser(payload);
      if (text && this.hasUserIdentity(user)) {
        const event: BridgeChatEvent = {
          event: "chat",
          type: "chat",
          platform: "tiktok",
          source: "ttsbridge",
          id: this.eventId("chat", message.payloadSha256, text),
          timestamp: Date.now(),
          user,
          message: text,
          raw: {
            frameId: message.frameId,
            method,
            payloadSha256: message.payloadSha256
          }
        };
        return event;
      }
    }

    if (this.isGiftMethod(method)) {
      const user = this.pickUser(payload);
      const gift = this.asObject(payload.gift || payload.giftInfo || payload);
      const name = this.pickString(gift, ["name", "giftName", "displayName"]);
      if (name && this.hasUserIdentity(user)) {
        const event: BridgeGiftEvent = {
          event: "gift",
          type: "gift",
          platform: "tiktok",
          source: "ttsbridge",
          id: this.eventId("gift", message.payloadSha256, name),
          timestamp: Date.now(),
          user,
          gift: {
            id: this.pickString(gift, ["id", "giftId"]) || null,
            name,
            repeatCount: this.pickNumber(payload, ["repeatCount", "comboCount", "count"]) ?? this.pickNumber(gift, ["repeatCount", "comboCount", "count"]) ?? 1,
            diamondCount: this.pickNumber(gift, ["diamondCount", "diamond", "value"]) ?? undefined,
            repeatEnd: this.pickBoolean(payload, ["repeatEnd", "isFinal", "streakEnd"]) ?? this.pickBoolean(gift, ["repeatEnd", "isFinal", "streakEnd"]) ?? true
          },
          raw: {
            frameId: message.frameId,
            method,
            payloadSha256: message.payloadSha256
          }
        };
        return event;
      }
    }

    if (this.isSocialMethod(method)) {
      const user = this.pickUser(payload);
      const messageText = this.findFollowSignal(this.collectJsonStrings(payload));
      if (messageText && this.hasUserIdentity(user)) {
        const renderedMessage = this.renderUserTemplate(messageText, user);
        const event: BridgeFollowEvent = {
          event: "follow",
          type: "follow",
          platform: "tiktok",
          source: "ttsbridge",
          id: this.eventId("follow", message.payloadSha256, user.uniqueId || user.displayName || renderedMessage),
          timestamp: Date.now(),
          user,
          message: renderedMessage,
          raw: {
            frameId: message.frameId,
            method,
            payloadSha256: message.payloadSha256
          }
        };
        return event;
      }
    }

    if (this.isLikeMethod(method)) {
      const user = this.pickUser(payload);
      const like = this.pickLikeCounts(payload);
      if (this.hasLikeSignal(like) || this.hasUserIdentity(user)) {
        const event: BridgeLikeEvent = {
          event: "like",
          type: "like",
          platform: "tiktok",
          source: "ttsbridge",
          id: this.eventId("like", message.payloadSha256, user.uniqueId || user.displayName || JSON.stringify(like)),
          timestamp: Date.now(),
          user: this.hasUserIdentity(user) ? user : undefined,
          like,
          raw: {
            frameId: message.frameId,
            method,
            payloadSha256: message.payloadSha256
          }
        };
        return event;
      }
    }

    return {
      event: "unknown",
      type: "unknown",
      platform: "tiktok",
      source: "ttsbridge",
      timestamp: Date.now(),
      reason: "low_confidence_or_unsupported_message",
      raw: {
        frameId: message.frameId,
        method,
        payloadSha256: message.payloadSha256,
        visibleStrings: message.visibleStrings
      }
    };
  }

  private unknown(payload: RoutedPayload): BridgeUnknownEvent {
    return {
      event: "unknown",
      type: "unknown",
      platform: "tiktok",
      source: "ttsbridge",
      timestamp: Date.now(),
      reason: "unrecognized_webcast_payload",
      raw: {
        frameId: payload.frame.id,
        payloadSha256: payload.frame.sha256
      }
    };
  }

  private normalizeGenericProto(proto: ProtoInspectionResult, frameId: string, payloadSha256: string): BridgeEvent[] {
    const events: BridgeEvent[] = [];
    for (const messageField of proto.fields) {
      const message = messageField.nested;
      if (!message) continue;

      const method = this.findDirectString(message, 1);
      const payload = message.fields.find((field) => field.fieldNumber === 2 && field.nested)?.nested;
      if (!method || !payload) continue;

      if (this.isChatMethod(method)) {
        const chat = this.chatFromGenericPayload(payload, method, frameId, payloadSha256);
        if (chat) events.push(chat);
      }

      if (this.isGiftMethod(method)) {
        const gift = this.giftFromGenericPayload(payload, method, frameId, payloadSha256);
        if (gift) events.push(gift);
      }

      if (this.isSocialMethod(method)) {
        const follow = this.followFromGenericPayload(payload, method, frameId, payloadSha256);
        if (follow) events.push(follow);
      }

      if (this.isLikeMethod(method)) {
        const like = this.likeFromGenericPayload(payload, method, frameId, payloadSha256);
        if (like) events.push(like);
      }
    }
    return events;
  }

  private chatFromGenericPayload(
    payload: ProtoInspectionResult,
    method: string,
    frameId: string,
    payloadSha256: string
  ): BridgeChatEvent | undefined {
    const message = this.findDirectString(payload, 3);
    const userField = payload.fields.find((field) => field.fieldNumber === 2 && field.nested)?.nested;
    const user = userField ? this.userFromGenericProto(userField) : {};
    if (!message || !this.hasUserIdentity(user)) return undefined;

    return {
      event: "chat",
      type: "chat",
      platform: "tiktok",
      source: "ttsbridge",
      id: this.eventId("chat", payloadSha256, message),
      timestamp: Date.now(),
      user,
      message,
      raw: {
        frameId,
        method,
        payloadSha256
      }
    };
  }

  private giftFromGenericPayload(
    payload: ProtoInspectionResult,
    method: string,
    frameId: string,
    payloadSha256: string
  ): BridgeGiftEvent | undefined {
    const user = this.findBestGenericUser(payload);
    const gift = this.findBestGenericGift(payload);
    if (!gift || !this.hasUserIdentity(user)) return undefined;

    return {
      event: "gift",
      type: "gift",
      platform: "tiktok",
      source: "ttsbridge",
      id: this.eventId("gift", payloadSha256, gift.name),
      timestamp: Date.now(),
      user,
      gift: {
        id: gift.id ?? null,
        name: gift.name,
        repeatCount: this.firstDirectNumber(payload, [5, 6]) ?? this.firstDirectNumber(payload, [3, 4, 10, 11, 12]) ?? 1,
        diamondCount: gift.diamondCount,
        repeatEnd: this.firstDirectBoolean(payload, [13, 8, 9, 12]) ?? true
      },
      raw: {
        frameId,
        method,
        payloadSha256
      }
    };
  }

  private followFromGenericPayload(
    payload: ProtoInspectionResult,
    method: string,
    frameId: string,
    payloadSha256: string
  ): BridgeFollowEvent | undefined {
    const user = this.findBestGenericUser(payload);
    const messageText = this.findFollowSignal(this.collectStrings(payload));
    if (!messageText || !this.hasUserIdentity(user)) return undefined;
    const message = this.renderUserTemplate(messageText, user);

    return {
      event: "follow",
      type: "follow",
      platform: "tiktok",
      source: "ttsbridge",
      id: this.eventId("follow", payloadSha256, user.uniqueId || user.displayName || message),
      timestamp: Date.now(),
      user,
      message,
      raw: {
        frameId,
        method,
        payloadSha256
      }
    };
  }

  private likeFromGenericPayload(
    payload: ProtoInspectionResult,
    method: string,
    frameId: string,
    payloadSha256: string
  ): BridgeLikeEvent | undefined {
    const user = this.findBestGenericUser(payload);
    const like = {
      count: this.firstDirectNumber(payload, [2, 4, 6, 7]),
      totalCount: this.firstDirectNumber(payload, [3, 8, 9, 10])
    };
    if (!this.hasLikeSignal(like) && !this.hasUserIdentity(user)) return undefined;

    return {
      event: "like",
      type: "like",
      platform: "tiktok",
      source: "ttsbridge",
      id: this.eventId("like", payloadSha256, user.uniqueId || user.displayName || JSON.stringify(like)),
      timestamp: Date.now(),
      user: this.hasUserIdentity(user) ? user : undefined,
      like,
      raw: {
        frameId,
        method,
        payloadSha256
      }
    };
  }

  private findBestGenericUser(payload: ProtoInspectionResult): BridgeUser {
    const candidates: Array<{ user: BridgeUser; score: number }> = [];
    const visit = (result: ProtoInspectionResult, path: number[]) => {
      const user = this.userFromGenericProto(result);
      let score = 0;
      if (user.displayName) score += 2;
      if (user.uniqueId && user.uniqueId !== user.displayName) score += 3;
      if (user.avatarUrl) score += 1;
      if ([2, 5, 7, 8].includes(path[0])) score += 2;
      if (score >= 4) candidates.push({ user, score });

      for (const field of result.fields) {
        if (field.nested) visit(field.nested, [...path, field.fieldNumber]);
      }
    };
    visit(payload, []);
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.user ?? {};
  }

  private userFromGenericProto(user: ProtoInspectionResult): BridgeUser {
    const nickname = this.findDirectString(user, 3) || this.findDirectString(user, 5);
    const uniqueId = this.findDirectString(user, 38) || this.findDirectString(user, 4) || nickname;
    const idValue = this.firstDirectNumber(user, [1, 2]);
    return {
      id: idValue === undefined ? null : String(idValue),
      uniqueId: uniqueId || null,
      nickname: nickname || null,
      displayName: nickname || uniqueId || null,
      avatarUrl: this.sanitizeAvatarUrl(this.collectStrings(user).find((value) => /^https?:\/\//i.test(value)))
    };
  }

  private findBestGenericGift(payload: ProtoInspectionResult): { name: string; id?: string | null; diamondCount?: number } | undefined {
    const knownGift = this.findKnownGenericGift(payload);
    if (knownGift) return knownGift;

    const candidates: Array<{ name: string; score: number; id?: string | null; diamondCount?: number }> = [];
    const visit = (result: ProtoInspectionResult, path: number[]) => {
      for (const field of result.fields) {
        const nextPath = [...path, field.fieldNumber];
        const root = nextPath[0];
        if (root === 1 || root === 2 || root === 19 || root === 21) continue;

        if (field.stringValue) {
          const score = this.scoreGiftNameCandidate(field.stringValue, nextPath);
          if (score > 0) {
            const name = this.cleanGiftName(field.stringValue);
            if (!name) continue;
            candidates.push({
              name,
              score,
              id: this.firstDirectNumber(result, [5, 1, 2, 3])?.toString() ?? null,
              diamondCount: this.firstDirectNumber(result, [11, 12, 13, 10, 7, 14])
            });
          }
        }

        if (field.nested) visit(field.nested, nextPath);
      }
    };

    visit(payload, []);
    candidates.sort((a, b) => b.score - a.score);
    return candidates[0]?.score && candidates[0].score >= 4 ? candidates[0] : undefined;
  }

  private findKnownGenericGift(payload: ProtoInspectionResult): { name: string; id?: string | null; diamondCount?: number } | undefined {
    const giftInfo = this.findDirectNested(payload, 15);
    if (!giftInfo) return undefined;

    const name = this.cleanGiftName(this.findDirectString(giftInfo, 16))
      ?? this.cleanGiftName(this.findDirectString(giftInfo, 2));
    if (!name) return undefined;

    const id = this.firstDirectNumber(payload, [2]) ?? this.firstDirectNumber(giftInfo, [5, 1, 2, 3]);
    return {
      name,
      id: id === undefined ? null : String(id),
      diamondCount: this.firstDirectNumber(giftInfo, [11, 12, 13, 10, 7, 14])
    };
  }

  private cleanGiftName(value: string | undefined): string | undefined {
    const text = value?.trim();
    if (!text) return undefined;
    const sentMatch = /^Sent\s+(.+)$/i.exec(text);
    const name = sentMatch?.[1]?.trim() ?? text;
    return this.looksLikeGiftName(name) ? name : undefined;
  }

  private scoreGiftNameCandidate(value: string, path: number[]): number {
    const text = value.trim();
    if (!this.looksLikeGiftName(text)) return 0;

    let score = 1;
    const root = path[0];
    const leaf = path[path.length - 1];

    if ([15, 16, 17, 18, 20, 22, 30, 31].includes(root)) score += 5;
    if ([2, 4, 5, 6, 11, 16, 21].includes(leaf)) score += 3;
    if (/^[A-Z][A-Za-z0-9 '&-]{1,40}$/.test(text)) score += 2;
    if (["Rose", "TikTok", "GG", "Heart Me", "Finger Heart"].includes(text)) score += 4;

    return score;
  }

  private looksLikeGiftName(value: string): boolean {
    if (value.length < 2 || value.length > 50) return false;
    if (/^https?:\/\//i.test(value)) return false;
    if (/Webcast|ttlive|rank|default|commentator|timestamp|community|rule|useast|maliva|alisg|tos-|tplv/i.test(value)) return false;
    if (/[{}[\]_:/"\\]/.test(value)) return false;
    if (/^\d+$/.test(value)) return false;
    if (/^[a-f0-9]{16,}$/i.test(value)) return false;
    if (/^[A-Za-z0-9+/=]{40,}$/.test(value)) return false;
    if (!/[A-Za-z]/.test(value)) return false;
    return true;
  }

  private findDirectString(result: ProtoInspectionResult, fieldNumber: number): string | undefined {
    return result.fields.find((field) => field.fieldNumber === fieldNumber && field.stringValue)?.stringValue;
  }

  private findDirectNested(result: ProtoInspectionResult, fieldNumber: number): ProtoInspectionResult | undefined {
    return result.fields.find((field) => field.fieldNumber === fieldNumber && field.nested)?.nested;
  }

  private firstDirectNumber(result: ProtoInspectionResult, fieldNumbers: number[]): number | undefined {
    for (const fieldNumber of fieldNumbers) {
      const field = result.fields.find((candidate) => candidate.fieldNumber === fieldNumber && typeof candidate.value === "number");
      if (field && typeof field.value === "number") return field.value;
    }
    return undefined;
  }

  private firstDirectBoolean(result: ProtoInspectionResult, fieldNumbers: number[]): boolean | undefined {
    const value = this.firstDirectNumber(result, fieldNumbers);
    if (value === undefined) return undefined;
    return value !== 0;
  }

  private collectStrings(result: ProtoInspectionResult): string[] {
    const strings: string[] = [];
    const visit = (field: ProtoField) => {
      if (field.stringValue) strings.push(field.stringValue);
      field.nested?.fields.forEach(visit);
    };
    result.fields.forEach(visit);
    return strings;
  }

  private collectJsonStrings(value: unknown, depth = 0): string[] {
    if (depth > 6 || value === null || value === undefined) return [];
    if (typeof value === "string") return [value];
    if (typeof value !== "object") return [];
    if (Array.isArray(value)) {
      return value.flatMap((item) => this.collectJsonStrings(item, depth + 1));
    }
    return Object.values(value as Record<string, unknown>).flatMap((item) => this.collectJsonStrings(item, depth + 1));
  }

  private findFollowSignal(strings: string[]): string | undefined {
    return strings.find((value) => {
      const normalized = value.trim();
      if (normalized.length < 4 || normalized.length > 200) return false;
      if (/followedDays|viewerLabel_follow/i.test(normalized)) return false;
      return /\bfollow(?:ed|s|ing)\b/i.test(normalized);
    });
  }

  private renderUserTemplate(value: string, user: BridgeUser): string {
    const displayName = user.displayName || user.nickname || user.uniqueId || "Someone";
    return value.replace(/\{0:user\}/g, displayName);
  }

  private pickLikeCounts(payload: Record<string, unknown>): { count?: number; totalCount?: number } {
    const likeObject = this.asObject(payload.like || payload.likeInfo || payload);
    return {
      count: this.pickNumber(payload, ["count", "likeCount", "likes", "repeatCount"])
        ?? this.pickNumber(likeObject, ["count", "likeCount", "likes", "repeatCount"]),
      totalCount: this.pickNumber(payload, ["totalCount", "totalLikeCount", "likeTotal", "total"])
        ?? this.pickNumber(likeObject, ["totalCount", "totalLikeCount", "likeTotal", "total"])
    };
  }

  private hasLikeSignal(like: { count?: number; totalCount?: number }): boolean {
    return typeof like.count === "number" || typeof like.totalCount === "number";
  }

  private isChatMethod(method: string): boolean {
    return /(^|\.)WebcastChatMessage$/.test(method) || method === "chat";
  }

  private isGiftMethod(method: string): boolean {
    return /(^|\.)WebcastGiftMessage$/.test(method) || method === "gift";
  }

  private isSocialMethod(method: string): boolean {
    return /(^|\.)WebcastSocialMessage$/.test(method) || method === "follow";
  }

  private isLikeMethod(method: string): boolean {
    return /(^|\.)WebcastLikeMessage$/.test(method) || method === "like";
  }

  private extractMethod(value: unknown): string | undefined {
    const object = this.asObject(value);
    return this.pickString(object, ["method", "type", "event"]);
  }

  private pickUser(payload: Record<string, unknown>): BridgeUser {
    const user = this.asObject(payload.user || payload.sender || payload.author || payload.fromUser || payload);
    const uniqueId = this.pickString(user, ["uniqueId", "unique_id", "secUid", "username", "userName"]);
    const nickname = this.pickString(user, ["nickname", "nickName", "displayName", "name"]);
    return {
      id: this.pickString(user, ["id", "userId", "uid"]) || null,
      uniqueId: uniqueId || null,
      nickname: nickname || null,
      displayName: nickname || uniqueId || null,
      avatarUrl: this.sanitizeAvatarUrl(this.pickString(user, ["avatarUrl", "avatarThumb", "profilePictureUrl"]))
    };
  }

  private hasUserIdentity(user: BridgeUser): boolean {
    return Boolean(user.id || user.uniqueId || user.displayName || user.nickname);
  }

  private pickString(object: Record<string, unknown>, keys: string[]): string | undefined {
    for (const key of keys) {
      const value = object[key];
      if (typeof value === "string" && value.trim()) return value;
      if (typeof value === "number" && Number.isFinite(value)) return String(value);
    }
    return undefined;
  }

  private pickNumber(object: Record<string, unknown>, keys: string[]): number | undefined {
    for (const key of keys) {
      const value = object[key];
      if (typeof value === "number" && Number.isFinite(value)) return value;
      if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
    }
    return undefined;
  }

  private pickBoolean(object: Record<string, unknown>, keys: string[]): boolean | undefined {
    for (const key of keys) {
      const value = object[key];
      if (typeof value === "boolean") return value;
      if (value === "true") return true;
      if (value === "false") return false;
    }
    return undefined;
  }

  private asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" ? value as Record<string, unknown> : {};
  }

  private sanitizeAvatarUrl(value: string | undefined): string | null {
    if (!value) return null;
    try {
      const url = new URL(value);
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch {
      return null;
    }
  }

  private eventId(type: string, hash = "", discriminator = ""): string {
    const digest = createHash("sha256").update(`${type}:${hash}:${discriminator}:${Date.now()}`).digest("hex").slice(0, 16);
    return `evt_${digest}`;
  }
}
