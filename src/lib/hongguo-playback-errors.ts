// Fixed public messages only. Never display provider error bodies, signed URLs,
// account/session data or filesystem paths in the player.
const messages: Record<string, string> = {
  VIDEO_MODEL_EMPTY: '紅果尚未返回播放資料，請稍後重試或切換集數。',
  VIDEO_MODEL_HTTP: '紅果播放接口暫時未接受請求，請稍後重試。',
  VIDEO_MODEL_TRANSPORT: '紅果播放接口連線失敗，請重試。',
  VIDEO_MODEL_TRANSPORT_TIMEOUT: '紅果準備播放資料逾時，請重試。',
  VIDEO_MODEL_READ: '紅果播放資料讀取失敗，請重試。',
  VIDEO_MODEL_INVALID_JSON: '紅果播放資料格式異常，請稍後重試。',
  DEVICE_REGISTER_FAILED: '紅果播放連線尚未準備完成，請稍後重試。',
  UPSTREAM_ACCESS_DENIED: '紅果未允許播放此集，請切換集數或稍後重試。',
};

export function hongguoPlaybackMessage(code: unknown): string | undefined {
  return typeof code === 'string' && Object.hasOwn(messages, code)
    ? messages[code]
    : undefined;
}
