# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, or updated by the authenticated user whose `request.auth.uid == userId`, with `data.uid == request.auth.uid`, immutable `uid`, `employeeId`, `createdAt`, and strictly `role == 'employee'` (no client self-escalation).
2. An `EmployeeKeyVault` document at `/employeeKeyVault/{employeeId}` stores only PBKDF2 + AES-GCM ciphertext (`encryptedEmail`, `iv`, `salt`) and never plaintext PII; `list` is strictly denied so employee IDs cannot be enumerated. Creation requires `request.auth != null` and `data.uid == request.auth.uid`. Updates require `existing().uid == request.auth.uid` and only modify ciphertext fields and `updatedAt`.
3. Every string and ID field enforces strict `.size()` bounds and regex (`^[a-zA-Z0-9_\\-]+$` for IDs), and all `createdAt` / `updatedAt` timestamps must match `request.time`.
4. All unmatched paths fall through to the default-deny rule `match /{document=**} { allow read, write: if false; }`.

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated `get` on `/users/uid_other` -> `PERMISSION_DENIED`
2. Authenticated non-owner `get` on `/users/uid_other` -> `PERMISSION_DENIED`
3. Authenticated `list` on `/users` -> `PERMISSION_DENIED`
4. Authenticated `list` on `/employeeKeyVault` -> `PERMISSION_DENIED`
5. Shadow field injection (`isAdmin: true`) during `/users/{uid}` create -> `PERMISSION_DENIED`
6. Role escalation (`role: 'admin'`) during `/users/{uid}` create -> `PERMISSION_DENIED`
7. Identity spoofing (`uid: 'victim_uid'`) during `/users/{attacker_uid}` create -> `PERMISSION_DENIED`
8. Fake client timestamp (`createdAt: Timestamp(2020)`) on `/users/{uid}` create -> `PERMISSION_DENIED`
9. Immutable field tampering (`employeeId` modified) on `/users/{uid}` update -> `PERMISSION_DENIED`
10. Over-length string (>1KB) in `employeeId` path or `fullName` -> `PERMISSION_DENIED`
11. Unauthenticated `create` on `/employeeKeyVault/501234` -> `PERMISSION_DENIED`
12. Cross-user overwrite on `/employeeKeyVault/501234` (`uid != existing().uid`) -> `PERMISSION_DENIED`
