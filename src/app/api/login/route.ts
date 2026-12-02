/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import { calculateSignature } from '@/lib/auth/server';
import { getOwnerUsername } from '@/lib/auth/shared';
import { getConfig } from '@/lib/config';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

// 读取存储类型环境变量，默认 localstorage
const STORAGE_TYPE =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as
    'localstorage' | 'redis' | 'upstash' | 'kvrocks' | undefined) ||
  'localstorage';
// 生成认证Cookie（带签名）
async function generateAuthCookie(
  username?: string,
  password?: string,
  role?: 'owner' | 'admin' | 'user',
): Promise<string> {
  const authData: any = { role: role || 'user' };

  // NEVER store plaintext password in cookie, even for localstorage mode.
  // We will sign the cookie using the admin password as the secret key.

  // Use a default username for localstorage mode if none provided
  const effectiveUsername = username || 'admin';
  authData.username = effectiveUsername;

  // Always sign cookies so server-side verification stays consistent.
  // calculateSignature internally uses AUTH_SECRET || PASSWORD.
  const timestamp = Date.now();
  const signature = await calculateSignature(
    effectiveUsername,
    authData.role,
    timestamp,
  );
  authData.signature = signature;
  authData.timestamp = timestamp;

  return encodeURIComponent(JSON.stringify(authData));
}

export async function POST(req: NextRequest) {
  try {
    // console.log('[Login] Request received. Storage Type:', STORAGE_TYPE);

    // Check Env Vars Presence
    /*
    console.log('[Login] Env Check:', {
      hasPassword: !!process.env.PASSWORD,
      passwordLen: process.env.PASSWORD?.length,
      username: process.env.USERNAME || '(default: admin)',
      next_public_storage_type: process.env.NEXT_PUBLIC_STORAGE_TYPE,
      disable_secure_cookies: process.env.DISABLE_SECURE_COOKIES,
    });
    */

    // 本地 / localStorage 模式——仅校验固定密码
    if (STORAGE_TYPE === 'localstorage') {
      const envPassword = process.env.PASSWORD;
      const ownerUsername = getOwnerUsername();
      console.log('[Login] Mode: LocalStorage');

      // 未配置 PASSWORD 时直接放行
      if (!envPassword) {
        console.log('[Login] No PASSWORD configured, allowing access.');
        const response = NextResponse.json({ ok: true });
        response.cookies.set('auth', '', {
          path: '/',
          expires: new Date(0),
          sameSite: 'lax',
          httpOnly: false,
          secure: process.env.NODE_ENV === 'production',
        });
        return response;
      }

      const body = await req.json();
      const { password, username } = body;

      /*
      console.log('[Login] Body:', { username, passwordProvided: !!password });

      if (typeof password !== 'string' || !password) {
        console.log('[Login] Password missing or invalid type');
        return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
      }
      */
      if (typeof password !== 'string' || !password) {
        return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
      }

      // Check password first
      if (password !== envPassword) {
        /*
        console.log(
          '[Login] Password mismatch. Provided len:',
          password.length,
          'Expected len:',
          envPassword.length,
        );
        */
        return NextResponse.json(
          { ok: false, error: '密码错误' },
          { status: 401 },
        );
      }

      // If username was provided, also validate it matches the env USERNAME (or defaults to 'admin')
      if (username) {
        if (username.toLowerCase() !== ownerUsername.toLowerCase()) {
          console.log(
            '[Login] Username mismatch:',
            username,
            'Expected:',
            ownerUsername,
          );
          return NextResponse.json(
            { ok: false, error: '用户名或密码错误' },
            { status: 401 },
          );
        }
      }

      console.log('[Login] LocalStorage Success');
      // 验证成功，设置认证cookie
      const response = NextResponse.json({ ok: true });
      const cookieValue = await generateAuthCookie(
        ownerUsername,
        password,
        'owner',
      );
      const expires = new Date();
      expires.setDate(expires.getDate() + 7); // 7天过期

      const isSecure =
        process.env.NODE_ENV === 'production' &&
        process.env.DISABLE_SECURE_COOKIES !== 'true';
      console.log('[Login] Cookie Options - Secure:', isSecure);

      response.cookies.set('auth', cookieValue, {
        path: '/',
        expires,
        sameSite: 'lax',
        httpOnly: false, // PWA compabitility
        secure: isSecure,
      });

      // Set public UI cookie
      response.cookies.set(
        'auth-user',
        encodeURIComponent(
          JSON.stringify({
            username: ownerUsername,
            role: 'owner',
            disableYellowFilter: true, // Owner always exempt
          }),
        ),
        {
          path: '/',
          expires,
          sameSite: 'lax',
          httpOnly: false,
          secure:
            process.env.NODE_ENV === 'production' &&
            process.env.DISABLE_SECURE_COOKIES !== 'true',
        },
      );

      return response;
    }

    // 数据库 / redis 模式——校验用户名并尝试连接数据库
    const { username, password } = await req.json();
    /*
    console.log('[Login] Request Data:', {
      username,
      passwordProvided: !!password,
    });
    */

    if (!username || typeof username !== 'string') {
      return NextResponse.json({ error: '用户名不能为空' }, { status: 400 });
    }
    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: '密码不能为空' }, { status: 400 });
    }

    const lowerUsername = username.toLowerCase();
    const ownerUsername = getOwnerUsername();
    const envUsername = ownerUsername.toLowerCase();
    const envPassword = process.env.PASSWORD;

    console.log('[Login] Check Env Match:', {
      lowerUsername,
      envUsername,
      passwordMatch: password === envPassword,
    });

    // 可能是站长，直接读环境变量
    if (lowerUsername === envUsername && password === envPassword) {
      console.log('[Login] Owner Success (Environment Variable Match)');
      // 验证成功，设置认证cookie
      const response = NextResponse.json({ ok: true });
      const cookieValue = await generateAuthCookie(
        ownerUsername,
        password,
        'owner',
      );
      const expires = new Date();
      expires.setDate(expires.getDate() + 7); // 7天过期

      const isSecure =
        process.env.NODE_ENV === 'production' &&
        process.env.DISABLE_SECURE_COOKIES !== 'true';

      response.cookies.set('auth', cookieValue, {
        path: '/',
        expires,
        sameSite: 'lax',
        httpOnly: false,
        secure: isSecure,
      });

      // Set public UI cookie
      response.cookies.set(
        'auth-user',
        encodeURIComponent(
          JSON.stringify({
            username: ownerUsername,
            role: 'owner',
            disableYellowFilter: true, // Owner always exempt
          }),
        ),
        {
          path: '/',
          expires,
          sameSite: 'lax',
          httpOnly: false,
          secure: isSecure,
        },
      );

      return response;
    } else if (lowerUsername === envUsername) {
      console.log('[Login] Owner Username matched but Password mismatch');
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 });
    }

    console.log('[Login] Checking DB for user:', lowerUsername);

    // 校验用户密码
    try {
      // The session must belong to the exact account whose credentials verified;
      // case-folding here would let "Alice" log in as a different "alice".
      let canonicalUsername: string | null = null;
      if (await db.verifyUser(lowerUsername, password)) {
        canonicalUsername = lowerUsername;
      } else if (
        username !== lowerUsername &&
        (await db.verifyUser(username, password))
      ) {
        canonicalUsername = username;
      }

      if (!canonicalUsername) {
        return NextResponse.json(
          { error: '用户名或密码错误' },
          { status: 401 },
        );
      }

      const config = await getConfig();
      const user = config.UserConfig.Users.find(
        (u) => u.username === canonicalUsername,
      );
      if (!user) {
        return NextResponse.json(
          { error: '用户名或密码错误' },
          { status: 401 },
        );
      }
      if (user.banned) {
        return NextResponse.json({ error: '用户被封禁' }, { status: 401 });
      }

      console.log('[Login] DB Success');
      // 验证成功，设置认证cookie
      const response = NextResponse.json({ ok: true });
      const cookieValue = await generateAuthCookie(
        canonicalUsername,
        password,
        user.role || 'user',
      );
      const expires = new Date();
      expires.setDate(expires.getDate() + 7); // 7天过期

      response.cookies.set('auth', cookieValue, {
        path: '/',
        expires,
        sameSite: 'lax',
        httpOnly: false,
        secure:
          process.env.NODE_ENV === 'production' &&
          process.env.DISABLE_SECURE_COOKIES !== 'true',
      });

      // Set public UI cookie
      response.cookies.set(
        'auth-user',
        encodeURIComponent(
          JSON.stringify({
            username: canonicalUsername,
            role: user.role || 'user',
            disableYellowFilter: user?.disableYellowFilter,
          }),
        ),
        {
          path: '/',
          expires,
          sameSite: 'lax',
          httpOnly: false,
          secure:
            process.env.NODE_ENV === 'production' &&
            process.env.DISABLE_SECURE_COOKIES !== 'true',
        },
      );

      return response;
    } catch (err) {
      console.error('[Login] DB Verification Failed:', err);
      return NextResponse.json({ error: '数据库错误' }, { status: 500 });
    }
  } catch (error) {
    console.error('[Login] Exception:', error);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
