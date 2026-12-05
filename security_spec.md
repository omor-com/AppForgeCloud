# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Identity Isolation**: Every `/users/{userId}`, `/apps/{appId}`, and `/builds/{buildId}` document is strictly scoped to its authenticated, email-verified owner (`request.auth.uid`), or a verified platform admin.
2. **Quota & Plan Integrity**: Users cannot self-assign `plan: 'pro'`, raise `quotaLimit`, or reset `quotaUsed` below its existing value. `quotaUsed` may only increment by `1` up to `quotaLimit`.
3. **Immutable App Identity & Keystore**: Once an `AppProject` is created, `ownerUid`, `packageName`, `keystoreAlias`, `keystoreSha256`, `encryptedKeystore`, and `createdAt` can NEVER be altered.
4. **Monotonic Version Code**: On `AppProject` updates, `versionCode` must be `>= existing().versionCode` (never rolled back below a published version).
5. **Relational Build Integrity**: A `BuildRecord` cannot exist without an existing parent `AppProject` owned by `request.auth.uid` whose `packageName` matches the build's `packageName`.
6. **Terminal Build State Lock**: Once a `BuildRecord` reaches `status == 'success'` or `status == 'failed'`, no further client updates are allowed (except by admin).
7. **Server Timestamps & Bounded Payloads**: All `createdAt` and `updatedAt` fields must equal `request.time`; all string/array fields have strict upper bounds.

## 2. The "Dirty Dozen" Attack Payloads
1. **Self-Assigned Pro Plan**: `CREATE /users/{uid}` with `plan: "pro", quotaLimit: 9999` -> `PERMISSION_DENIED`.
2. **Quota Reset / Inflation**: `UPDATE /users/{uid}` changing `quotaLimit: 500` or `quotaUsed: 0` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: `GET /users/{otherUid}` by a non-admin authenticated user -> `PERMISSION_DENIED`.
4. **Shadow Ghost Field Injection**: `CREATE /apps/{appId}` with extra key `isVerified: true` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /apps/{appId}` with `ownerUid: "victim-uid"` -> `PERMISSION_DENIED`.
6. **Immutable PackageName Tamper**: `UPDATE /apps/{appId}` modifying `packageName` -> `PERMISSION_DENIED`.
7. **Immutable Keystore Tamper**: `UPDATE /apps/{appId}` modifying `encryptedKeystore` or `keystoreSha256` -> `PERMISSION_DENIED`.
8. **VersionCode Downgrade**: `UPDATE /apps/{appId}` setting `versionCode: 1` when existing is `3` -> `PERMISSION_DENIED`.
9. **Orphan Build Creation**: `CREATE /builds/{buildId}` referencing non-existent or another user's `appId` -> `PERMISSION_DENIED`.
10. **Terminal State Mutation**: `UPDATE /builds/{buildId}` changing `status` after it reached `'success'` -> `PERMISSION_DENIED`.
11. **ID Poisoning / Denial of Wallet**: `CREATE /apps/{2000_char_id}` or oversized `encryptedKeystore` (> 16KB) -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: `LIST /apps` or `LIST /builds` without `where('ownerUid', '==', uid)` -> `PERMISSION_DENIED`.
