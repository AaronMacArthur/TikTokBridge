export type NormalizedTikTokMethod =
  | "WebcastChatMessage"
  | "WebcastGiftMessage"
  | "WebcastMemberMessage"
  | "WebcastSocialMessage"
  | "WebcastLikeMessage"
  | "WebcastRoomUserSeqMessage"
  | string;

export type DecodedTikTokMessage = {
  method?: NormalizedTikTokMethod;
  payload: unknown;
  frameId?: string;
  payloadSha256?: string;
  visibleStrings?: string[];
};
