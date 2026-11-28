/**
 * Firestore Security Rules Adversarial Test Suite (Dirty Dozen)
 * Verifies all 12 security invariants documented in security_spec.md.
 * Intended to be executed against the Firebase Emulator Suite when available.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: { uid: string; emailVerified: boolean } | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-User Prompt Read',
    actor: { uid: 'user_b', emailVerified: true },
    operation: 'get',
    path: '/users/user_a/prompts/prompt_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User Profile PII Read',
    actor: { uid: 'user_b', emailVerified: true },
    operation: 'get',
    path: '/users/user_a',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    actor: { uid: 'user_a', emailVerified: false },
    operation: 'create',
    path: '/users/user_a/prompts/prompt_1',
    payload: { id: 'prompt_1', ownerId: 'user_a', title: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Create',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'create',
    path: '/users/user_a/prompts/prompt_1',
    payload: { id: 'prompt_1', ownerId: 'user_b', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow Field Injection (UserProfile)',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'create',
    path: '/users/user_a',
    payload: { uid: 'user_a', displayName: 'Alice', email: 'a@example.com', photoURL: '', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection (Prompt Update)',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'update',
    path: '/users/user_a/prompts/prompt_1',
    payload: { published: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Immutable Field Tampering',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'update',
    path: '/users/user_a/prompts/prompt_1',
    payload: { ownerId: 'user_b' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Client-Spoofed Timestamp',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'create',
    path: '/users/user_a/folders/folder_1',
    payload: { id: 'folder_1', ownerId: 'user_a', name: 'Eng', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'ID Poisoning',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'create',
    path: '/users/user_a/prompts/bad$id..injection',
    payload: { id: 'bad$id..injection', ownerId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Value Poisoning / Oversized Prompt & Tags',
    actor: { uid: 'user_a', emailVerified: true },
    operation: 'create',
    path: '/users/user_a/prompts/prompt_big',
    payload: { id: 'prompt_big', ownerId: 'user_a', userPrompt: 'x'.repeat(60000), tags: Array(25).fill('t') },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned Subcollection Write Without Parent User Doc',
    actor: { uid: 'ghost_user', emailVerified: true },
    operation: 'create',
    path: '/users/ghost_user/prompts/prompt_1',
    payload: { id: 'prompt_1', ownerId: 'ghost_user' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-User List Scraping',
    actor: { uid: 'user_b', emailVerified: true },
    operation: 'list',
    path: '/users/user_a/prompts',
    expected: 'PERMISSION_DENIED',
  },
];
