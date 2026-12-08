import { safeMaybeDoubleDecode } from './shared';
import { AuthInfo, ROLE_SET } from './types';

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;

  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) return trimmed.slice(prefix.length);
  }
  return null;
}

function parseAuthCookieValue(raw: string | null): AuthInfo | null {
  if (!raw) return null;

  try {
    const decoded = safeMaybeDoubleDecode(raw);
    const val = JSON.parse(decoded);

    const username =
      typeof val?.username === 'string' ? val.username : undefined;
    const role = val?.role;

    // Strict validation prevents UI hydration errors
    if (!username || !ROLE_SET.has(role)) return null;

    return {
      username,
      role,
      timestamp: typeof val?.timestamp === 'number' ? val.timestamp : undefined,
      disableYellowFilter:
        typeof val?.disableYellowFilter === 'boolean'
          ? val.disableYellowFilter
          : undefined,
    };
  } catch {
    return null;
  }
}

export function getAuthInfoFromBrowserCookie(): AuthInfo | null {
  return (
    parseAuthCookieValue(getCookie('auth-user')) ??
    parseAuthCookieValue(getCookie('auth'))
  );
}
