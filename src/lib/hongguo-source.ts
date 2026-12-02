/** Built-in provider identity. No account or backend addresses reach the browser. */
export const HONGGUO_SOURCE_KEY = 'hongguo';
export const HONGGUO_API = 'builtin:hongguo';

export function hongguoCoreOrigin(): string | undefined {
  const configured = process.env.HONGGUO_CORE_URL;
  if (!configured) return undefined;
  try {
    const url = new URL(configured);
    if (
      url.protocol !== 'http:' ||
      !['127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash ||
      url.pathname !== '/'
    ) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function hongguoEnabled(): boolean {
  return !!hongguoCoreOrigin();
}
