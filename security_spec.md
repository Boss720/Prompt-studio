# Prompt Studio Firestore Security Specification

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every prompt (`/users/{userId}/prompts/{promptId}`) and folder (`/users/{userId}/folders/{folderId}`) belongs exclusively to `userId`. No user can read, list, create, update, or delete another user's profile, folders, or prompts.
2. **Verified Identity Mandate**: All authenticated reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate Parent Existence**: Subcollection documents (`folders`, `prompts`) cannot be created, updated, read (`get`), or deleted unless the parent `/users/{userId}` document exists.
4. **Immutable Ownership & Provenance**: `uid`, `id`, `ownerId`, and `createdAt` can never be altered after document creation.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must strictly equal server `request.time`.
6. **Strict Schema & Volumetric Caps**: No shadow/unknown fields (`hasAll` + `hasOnly`), valid regex IDs (`^[a-zA-Z0-9_\-]+$`), bounded string lengths, and bounded arrays/maps (`tags <= 20`, `versions <= 50`, `variableDefaults <= 50`, `variableMeta <= 50`).

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Cross-User Prompt Read**: Authenticated `user_b` attempts `get` on `/users/user_a/prompts/p1`.
2. **Cross-User Profile PII Read**: Authenticated `user_b` attempts `get` on `/users/user_a`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/user_a/prompts/p1`.
4. **Identity Spoofing on Create**: Authenticated `user_a` creates `/users/user_a/prompts/p1` with `ownerId: "user_b"`.
5. **Shadow Field Injection (UserProfile)**: `user_a` creates `/users/user_a` including an extra ghost field `isAdmin: true`.
6. **Shadow Field Injection (Prompt Update)**: `user_a` updates `/users/user_a/prompts/p1` adding ghost field `published: true`.
7. **Immutable Field Tampering**: `user_a` updates `/users/user_a/prompts/p1` modifying `ownerId` or `createdAt`.
8. **Client-Spoofed Timestamp**: `user_a` creates `/users/user_a/prompts/p1` with a backdated `createdAt` instead of `request.time`.
9. **ID Poisoning**: `user_a` creates `/users/user_a/prompts/../../evil$id` or a >128 char document ID.
10. **Value Poisoning / Denial of Wallet**: `user_a` writes a 60,000-char `userPrompt` (exceeding 50,000 cap) or 25 tags (exceeding 20 cap).
11. **Orphaned Subcollection Write**: `user_a` attempts to create `/users/user_a/prompts/p1` before `/users/user_a` exists.
12. **Unfiltered List Scraping**: Authenticated `user_b` attempts `list` on `/users/user_a/prompts` (blocked because `request.auth.uid == userId` and `resource.data.ownerId == request.auth.uid` fail).
