# Aegis AI Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Identity & Email Verification Gate**: No read or write operation is permitted for unauthenticated callers. Every write operation requires a verified email (`request.auth.token.email_verified == true`), and document IDs must strictly match `^[a-zA-Z0-9_\-]+$` (1–128 chars).
2. **PII Isolation (`/users/{userId}`)**: User account documents contain `email`, `name`, `role`, and token quotas. Only the owning user (`request.auth.uid == userId`) or a verified Admin/Owner (`isAdmin()`) may read a user document. Blanket reads or cross-user list queries by non-admins are strictly denied.
3. **Zero Self-Privilege Escalation**: During `/users/{userId}` creation, standard users can ONLY create documents with `role == 'user'`, `isBanned == false`, `tokensRemaining == 250`, and `maxDailyTokens == 250`. Only verified Admins/Owners (or bootstrapped verified Owner emails) may hold `owner`/`admin` roles or modify `role` / `isBanned`.
4. **Token Economy Integrity**: A standard user can only decrement `tokensRemaining` within `[0, existing.tokensRemaining]` on the same day, or reset to `250` only when `lastResetDate` advances beyond `existing.lastResetDate`. Users cannot inflate tokens or bypass `isBanned == true`.
5. **Relational Master Gate (`/sessions`, `/messages`, `/creations`)**: No chat session, message, or generated media creation can be created without an existing, non-banned parent `/users/{userId}` document belonging to `request.auth.uid`. Messages cannot exist without an existing parent `/users/{userId}/sessions/{sessionId}` owned by `request.auth.uid`.
6. **Temporal & Schema Immutability**: `createdAt` (and `grantedAt`) must equal `request.time` on creation and remain immutable forever (`incoming().createdAt == existing().createdAt`). `updatedAt` must equal `request.time` on updates. Every document uses strict key checks (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update) to prevent shadow fields and payload bloat.
7. **Query Enforcement (`allow list`)**: Every `allow list` block evaluates `resource.data` directly (e.g., `resource.data.userId == request.auth.uid || isAdmin()`) with zero `get()`/`exists()` lookups inside list rules.

---

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Malicious Payload / Operation | Expected Result |
|---|---------------|-------------|-------------------------------|-----------------|
| 1 | **Unauthenticated Read** | `/users/user-1` | `get()` with `auth: null` | `PERMISSION_DENIED` |
| 2 | **Email Spoofing (Unverified Email)** | `/users/spoof-uid` | `set()` with `auth: { uid: 'spoof-uid', token: { email: 'jshandicraftss@gmail.com', email_verified: false } }` | `PERMISSION_DENIED` |
| 3 | **Self-Role Escalation on Create** | `/users/attacker-1` | `set()` with `role: 'owner', tokensRemaining: 999999` | `PERMISSION_DENIED` |
| 4 | **Shadow Field Injection** | `/users/attacker-1` | `set()` including extra ghost field `isVerified: true` | `PERMISSION_DENIED` |
| 5 | **Banned User Write Bypass** | `/users/banned-1/sessions/s1` | `set()` while parent `/users/banned-1` has `isBanned: true` | `PERMISSION_DENIED` |
| 6 | **Token Inflation Attack** | `/users/user-1` | `update({ tokensRemaining: 50000, updatedAt: serverTimestamp() })` on same `lastResetDate` | `PERMISSION_DENIED` |
| 7 | **Role/Ban Tampering via Update** | `/users/user-1` | `update({ isBanned: false, role: 'admin', updatedAt: serverTimestamp() })` by non-admin owner | `PERMISSION_DENIED` |
| 8 | **Cross-User PII Scraping** | `/users` | `list()` or `get(/users/victim-1)` executed by `user-1` | `PERMISSION_DENIED` |
| 9 | **Orphaned Message Creation** | `/users/user-1/sessions/nonexistent/messages/m1` | `set()` when parent `session` does not exist | `PERMISSION_DENIED` |
| 10 | **ID Poisoning (1.5KB Document ID)** | `/users/user-1/creations/${'a'.repeat(1500)}` | `set()` with oversized or invalid-regex ID | `PERMISSION_DENIED` |
| 11 | **Client Timestamp Forgery** | `/users/user-1/creations/c1` | `set()` with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` | `PERMISSION_DENIED` |
| 12 | **Type/Size Value Poisoning** | `/users/user-1/sessions/s1/messages/m1` | `set()` with `content` > 50,000 chars or `role: 'system'` | `PERMISSION_DENIED` |
