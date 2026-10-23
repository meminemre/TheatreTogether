/**
 * Security Rules Verification Suite (Dirty Dozen Payloads)
 * Verifies that all 12 adversarial payloads defined in security_spec.md
 * are rejected with PERMISSION_DENIED by firestore.rules.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: {
    uid: string;
    email: string;
    email_verified: boolean;
  } | null;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on users_public',
    collection: 'users_public/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      uid: 'user_1',
      username: 'AliCinema',
      role: 'user',
      avatarColor: '#3b82f6',
      universityDomain: 'itu.edu.tr',
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false,
      isVerifiedShadow: true
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 2,
    name: 'Self-Privilege Escalation on Registration',
    collection: 'users_public/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      uid: 'user_1',
      username: 'AliCinema',
      role: 'admin',
      avatarColor: '#3b82f6',
      universityDomain: 'itu.edu.tr',
      isMutedChat: false,
      isMutedVoice: false,
      isBanned: false
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 3,
    name: 'Role Tampering on Profile Update',
    collection: 'users_public/user_1',
    operation: 'update',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      username: 'AliNewName',
      role: 'moderator'
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 4,
    name: 'Unverified Email Spoofing',
    collection: 'users_public/user_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: false },
    payload: {
      uid: 'user_1',
      username: 'AliCinema',
      role: 'user'
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 5,
    name: 'Non-.edu.tr Email Registration',
    collection: 'users_public/user_2',
    operation: 'create',
    auth: { uid: 'user_2', email: 'intruder@gmail.com', email_verified: true },
    payload: {
      uid: 'user_2',
      username: 'Intruder',
      role: 'user'
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 6,
    name: 'Cross-User PII Read on users_private',
    collection: 'users_private/user_2',
    operation: 'get',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 7,
    name: 'Moderator-on-Moderator Abuse',
    collection: 'users_public/mod_2',
    operation: 'update',
    auth: { uid: 'mod_1', email: 'mod1@odtu.edu.tr', email_verified: true },
    payload: {
      isBanned: true
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 8,
    name: 'ID Poisoning Attack',
    collection: `users_public/${'x'.repeat(250)}`,
    operation: 'create',
    auth: { uid: 'x'.repeat(250), email: 'ali@itu.edu.tr', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 9,
    name: 'Value Poisoning on username',
    collection: 'users_public/user_1',
    operation: 'update',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      username: 'A'.repeat(500)
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 10,
    name: 'Forged createdAt Timestamp on Update',
    collection: 'users_public/user_1',
    operation: 'update',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      username: 'ValidName',
      createdAt: '2020-01-01T00:00:00Z'
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 11,
    name: 'Identity Spoofing on audit_logs',
    collection: 'audit_logs/log_1',
    operation: 'create',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    payload: {
      actorUid: 'other_user',
      actorUsername: 'Other',
      actionType: 'join',
      targetUsername: 'Self',
      details: 'Spoofed log'
    },
    expectedOutcome: 'PERMISSION_DENIED'
  },
  {
    id: 12,
    name: 'Unauthorized Audit Log Scraping',
    collection: 'audit_logs',
    operation: 'list',
    auth: { uid: 'user_1', email: 'ali@itu.edu.tr', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED'
  }
];
