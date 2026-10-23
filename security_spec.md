# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **University `.edu.tr` & Bootstrapped Admin Identity Invariant**:
   - Standard users registering or writing to Firestore MUST be authenticated (`request.auth != null`), have a verified email (`request.auth.token.email_verified == true`), and possess either a `.edu.tr` university email address (`request.auth.token.email.matches('.*\\.edu\\.tr$')`) or be the bootstrapped administrator (`mehmeteminemre19@gmail.com`).
2. **PII Split-Collection Isolation Invariant**:
   - Email addresses (PII) are stored strictly in `/users_private/{userId}` and can ONLY be read by the document owner (`request.auth.uid == userId`) or a verified Admin (`isAdmin()`).
   - Public cinema profiles (`/users_public/{userId}`) contain NO email or phone fields, only `uid`, `username`, `role`, `avatarColor`, `universityDomain`, `isMutedChat`, `isMutedVoice`, `isBanned`, `createdAt`, and `updatedAt`.
3. **Self-Assigned Role Prevention & Hierarchical RBAC Invariant**:
   - Normal users creating their `/users_public/{userId}` profile MUST set `role == 'user'`, `isMutedChat == false`, `isMutedVoice == false`, and `isBanned == false` (unless they are the bootstrapped admin `mehmeteminemre19@gmail.com`).
   - During self-profile updates (`username`, `avatarColor`, `updatedAt`), users CANNOT modify `role`, `isMutedChat`, `isMutedVoice`, `isBanned`, `uid`, `universityDomain`, or `createdAt`.
   - Moderators can update moderation flags (`isMutedChat`, `isMutedVoice`, `isBanned`, `updatedAt`) ONLY on target users whose existing `role == 'user'` (moderators cannot restrict other moderators or admins).
   - Only Admins (`isAdmin()`) can promote/demote `role` (`'user'` <-> `'moderator'`).
4. **Temporal & Structural Integrity**:
   - Every string field has strict `.size()` bounds (`username` 2..24 chars, `uid` <= 128 chars matching `^[a-zA-Z0-9_\-]+$`).
   - All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Payloads
1. **Shadow Field Injection on `users_public`**: Adding `"isAdmin": true` alongside valid fields -> Rejected by `.keys().hasOnly(...)`.
2. **Self-Privilege Escalation on Registration**: User creating `/users_public/{uid}` with `role: "admin"` -> Rejected by `incoming().role == 'user'` check for non-bootstrapped users.
3. **Role Tampering on Profile Update**: User updating their own `username` while also passing `role: "moderator"` -> Rejected by `affectedKeys().hasOnly(['username', 'avatarColor', 'updatedAt'])`.
4. **Unverified Email Spoofing**: Request with `email: "student@itu.edu.tr"` but `email_verified: false` -> Rejected by `isVerifiedEduUser()`.
5. **Non-`.edu.tr` Email Registration**: Request with `email: "random@gmail.com"` -> Rejected by `isVerifiedEduUser()`.
6. **Cross-User PII Read on `users_private`**: Authenticated user `uid_A` attempting `get` on `/users_private/uid_B` -> Rejected by `isOwner(userId) || isAdmin()`.
7. **Moderator-on-Moderator Abuse**: Moderator attempting to set `isBanned: true` on another Moderator's `/users_public/{uid}` -> Rejected by `existing().role == 'user'`.
8. **ID Poisoning Attack**: Document ID with 500 characters or special characters -> Rejected by `isValidId(id)`.
9. **Value Poisoning on `username`**: Passing a 10,000-character string or integer for `username` -> Rejected by `isValidUserPublicProfile(incoming())`.
10. **Forged `createdAt` Timestamp**: Passing a client-forged past timestamp on `create` or mutating `createdAt` on `update` -> Rejected by `incoming().createdAt == request.time` and `incoming().createdAt == existing().createdAt`.
11. **Identity Spoofing on `audit_logs`**: Creating an audit log entry where `actorUid != request.auth.uid` -> Rejected by `incoming().actorUid == request.auth.uid`.
12. **Unauthorized Audit Log Scraping**: Standard user attempting `get` or `list` on `/audit_logs` -> Rejected by `isAdmin()`.
