/**
 * Firestore Security Rules TDD Specification ("Dirty Dozen" Verification Suite)
 * Verifies that every adversarial payload targeting Identity, Integrity, and State
 * is rejected with PERMISSION_DENIED by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: {
    uid: string;
    email?: string;
    email_verified?: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated user profile read',
    operation: 'get',
    path: '/users/user-1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified owner email spoofing',
    operation: 'create',
    path: '/users/spoof-uid',
    auth: { uid: 'spoof-uid', email: 'jshandicraftss@gmail.com', email_verified: false },
    payload: {
      uid: 'spoof-uid',
      email: 'jshandicraftss@gmail.com',
      name: 'Spoof',
      role: 'owner',
      tokensRemaining: 250,
      maxDailyTokens: 250,
      lastResetDate: '2026-11-22',
      isBanned: false,
      platform: 'web',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-assigned owner role escalation on registration',
    operation: 'create',
    path: '/users/attacker-1',
    auth: { uid: 'attacker-1', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker-1',
      email: 'attacker@example.com',
      name: 'Attacker',
      role: 'owner',
      tokensRemaining: 9999,
      maxDailyTokens: 9999,
      lastResetDate: '2026-11-22',
      isBanned: false,
      platform: 'web',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow field injection on user profile create',
    operation: 'create',
    path: '/users/attacker-1',
    auth: { uid: 'attacker-1', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker-1',
      email: 'attacker@example.com',
      name: 'Attacker',
      role: 'user',
      tokensRemaining: 250,
      maxDailyTokens: 250,
      lastResetDate: '2026-11-22',
      isBanned: false,
      platform: 'web',
      isVerified: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Banned user session creation attempt',
    operation: 'create',
    path: '/users/banned-1/sessions/session-1',
    auth: { uid: 'banned-1', email: 'banned@example.com', email_verified: true },
    payload: {
      id: 'session-1',
      userId: 'banned-1',
      title: 'Bypass Attempt',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Same-day token inflation attack',
    operation: 'update',
    path: '/users/user-1',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      tokensRemaining: 50000,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Non-admin modifying role and isBanned via update',
    operation: 'update',
    path: '/users/user-1',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      role: 'admin',
      isBanned: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Cross-user PII collection list query',
    operation: 'list',
    path: '/users',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Orphaned chat message creation under missing session',
    operation: 'create',
    path: '/users/user-1/sessions/missing-session/messages/msg-1',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      id: 'msg-1',
      userId: 'user-1',
      sessionId: 'missing-session',
      role: 'user',
      content: 'Hello',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'ID poisoning with 1500-character creation ID',
    operation: 'create',
    path: `/users/user-1/creations/${'a'.repeat(1500)}`,
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      id: 'a'.repeat(1500),
      userId: 'user-1',
      type: 'image',
      prompt: 'test',
      url: '/api/generated/test.png',
      tokensCost: 2,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged createdAt timestamp instead of server request.time',
    operation: 'create',
    path: '/users/user-1/creations/c-1',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      id: 'c-1',
      userId: 'user-1',
      type: 'image',
      prompt: 'neon city',
      url: '/api/generated/c1.png',
      tokensCost: 2,
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized message content exceeding 50,000 byte guard',
    operation: 'create',
    path: '/users/user-1/sessions/session-1/messages/msg-big',
    auth: { uid: 'user-1', email: 'user1@example.com', email_verified: true },
    payload: {
      id: 'msg-big',
      userId: 'user-1',
      sessionId: 'session-1',
      role: 'user',
      content: 'x'.repeat(55000),
    },
    expected: 'PERMISSION_DENIED',
  },
];
