export class WebcastSocketDetector {
  isTikTokSocket(url: string): boolean {
    const lowered = url.toLowerCase();
    if (!lowered.startsWith("ws://") && !lowered.startsWith("wss://")) return false;
    return lowered.includes("tiktok")
      || lowered.includes("byteoversea")
      || lowered.includes("ibytedtos")
      || lowered.includes("bytefcdn")
      || lowered.includes("bytedance")
      || lowered.includes("bytecdn");
  }

  isLikelyWebcastSocket(url: string): boolean {
    const lowered = url.toLowerCase();
    const pathLooksLive = lowered.includes("webcast")
      || lowered.includes("/im/")
      || lowered.includes("im-ws.tiktok")
      || lowered.includes("/ws/v2")
      || lowered.includes("live")
      || lowered.includes("push");
    return this.isTikTokSocket(url) && pathLooksLive;
  }
}
