/** @jest-environment node */
/* global jest, test, expect, beforeEach */
import { NextRequest } from 'next/server';

import { parseAndVerifyAuthCookie } from '@/lib/auth/edge';
import { setCachedConfig } from '@/lib/config';

process.env.NEXT_PUBLIC_STORAGE_TYPE = 'redis';

const passwords = {};
jest.mock('server-only', () => ({}));
jest.mock('@/lib/db', () => ({
  db: {
    verifyUser: jest.fn(async (u, p) => passwords[u] === p),
    getAdminConfig: jest.fn(async () => null),
  },
}));

const { POST } = require('@/app/api/login/route');

beforeEach(async () => {
  process.env.PASSWORD = 'owner-secret';
  for (const k of Object.keys(passwords)) delete passwords[k];
  passwords.Alice = 'alice-pass';
  passwords.alice = 'other-pass';
  await setCachedConfig({
    SourceConfig: [],
    LiveConfig: [],
    UserConfig: {
      Users: [
        { username: 'Alice', role: 'user', banned: false },
        { username: 'alice', role: 'admin', banned: false },
        { username: 'ghost', role: 'user', banned: true },
      ],
    },
  });
});

function login(username, password) {
  return POST(
    new NextRequest('http://localhost/api/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  );
}

async function sessionOf(res) {
  return parseAndVerifyAuthCookie(res.cookies.get('auth').value);
}

test('mixed-case account gets a session for itself, not a case-folded sibling', async () => {
  const res = await login('Alice', 'alice-pass');
  expect(res.status).toBe(200);
  const auth = await sessionOf(res);
  expect(auth.username).toBe('Alice');
  expect(auth.role).toBe('user');
  const publicAuth = JSON.parse(
    decodeURIComponent(res.cookies.get('auth-user').value),
  );
  expect(publicAuth.username).toBe('Alice');
  expect(publicAuth.role).toBe('user');
});

test('lower-case account keeps its own identity and role', async () => {
  const res = await login('alice', 'other-pass');
  expect(res.status).toBe(200);
  const auth = await sessionOf(res);
  expect(auth.username).toBe('alice');
  expect(auth.role).toBe('admin');
});

test('rejects wrong password and banned users', async () => {
  expect((await login('Alice', 'nope')).status).toBe(401);
  passwords.ghost = 'ghost-pass';
  expect((await login('ghost', 'ghost-pass')).status).toBe(401);
});

test('rejects credentials with no active configured account', async () => {
  passwords.orphan = 'orphan-pass';
  const res = await login('orphan', 'orphan-pass');
  expect(res.status).toBe(401);
  expect(res.cookies.get('auth')).toBeUndefined();
});

test('checks the ban on the actual mixed-case account', async () => {
  await setCachedConfig({
    SourceConfig: [],
    LiveConfig: [],
    UserConfig: {
      Users: [
        { username: 'Alice', role: 'user', banned: true },
        { username: 'alice', role: 'admin', banned: false },
      ],
    },
  });
  const res = await login('Alice', 'alice-pass');
  expect(res.status).toBe(401);
  expect(res.cookies.get('auth')).toBeUndefined();
});
