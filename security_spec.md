# HIVE FITNESS Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Strict Role Separation**: Users cannot self-assign `admin`, `staff`, or `trainer` roles during registration. Only `hivefitnesscenter@gmail.com` (verified) or existing `/admins/{uid}` grants admin privileges; `staff` and `trainer` roles require a pending admin-issued `/role_invites/{inviteId}` matching the caller's verified email.
2. **PII & Medical Isolation**: Client medical records (`/medical_records/{clientId}`) are readable and updatable only by Admins, the owning Client (`userId == request.auth.uid`), or the Client's assigned Trainer (`assignedTrainerEmail == request.auth.token.email`). Staff may create initial intake records during client registration but cannot read or alter sensitive medical history afterwards.
3. **Immutable Ownership & Timestamps**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update. `updatedAt` must equal `request.time` on updates.
4. **Configurable Staff Permissions**: Staff access to memberships, payments, attendance, and follow-ups is gated by `userDoc().data.permissions` on the server rules layer, not just UI hiding.
5. **No Blanket List Scraping**: Every `allow list` rule evaluates `resource.data` against `request.auth.uid`, `request.auth.token.email`, or verified staff/admin status.
6. **Payment & Discount Integrity**: Client-initiated renewals must use `razorpay_online` with `userId == request.auth.uid` and non-negative numeric amounts verified server-side.

## 2. "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation on `/users/{uid}`**: Client attempts `setDoc` with `{ role: 'admin', status: 'active' }` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection on `/clients/{id}`**: Attacker adds `{ isVipBypass: true }` alongside valid client fields -> `PERMISSION_DENIED` (`hasOnly` rejection).
3. **Unverified Email Spoof**: User with `email_verified: false` tries to create `/admins/{uid}` or read `/payments` -> `PERMISSION_DENIED`.
4. **Cross-Client PII Read**: Client A calls `getDoc` on Client B's `/clients/{clientBId}` -> `PERMISSION_DENIED`.
5. **Medical Snooping by Unassigned Trainer**: Trainer X attempts `getDoc` on `/medical_records/{clientYId}` where `assignedTrainerEmail != trainerX.email` -> `PERMISSION_DENIED`.
6. **Medical Snooping by Staff**: Staff attempts `getDoc` on `/medical_records/{clientId}` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: Client writes document with 200-char ID containing spaces/slashes -> `PERMISSION_DENIED` (`isValidId` regex/length rejection).
9. **Financial Report Scraping by Client/Trainer**: Client runs `getDocs(collection(db, 'payments'))` without `where('userId', '==', uid)` -> `PERMISSION_DENIED`.
10. **Expense Tampering by Staff**: Staff tries to create or delete `/expenses/{id}` -> `PERMISSION_DENIED` (Admin-only).
11. **Terminal Attendance Re-open**: Client attempts to change `attendance.status` from `checked_out` back to `checked_in` -> `PERMISSION_DENIED`.
12. **App Settings Tampering**: Staff attempts to update `hiveAppDiscountPercent` in `/app_settings/global` -> `PERMISSION_DENIED` (Admin-only).
