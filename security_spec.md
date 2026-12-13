# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
- Every document ID in `clinics`, `bookings`, and `admins` must match `^[a-zA-Z0-9_\\-]+$` and have length `<= 128`.
- `appConfig` only allows the fixed singleton document `settings`.
- All write operations require `request.auth != null && request.auth.token.email_verified == true`.
- `isAdmin()` requires `email_verified == true` AND either `request.auth.token.email == 'haymalik70@gmail.com'` or membership in `/admins/{uid}`.
- Bookings belong to `ownerUid == request.auth.uid`, must reference an existing open clinic (`clinics/$(clinicId)` with `isClosed == false`), must start with `status == 'confirmed'`, and must use server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
- `createdAt` and `ownerUid` are immutable after booking creation.
- Patient PII (`bookings`) can never be listed or fetched by non-admin users who are not `ownerUid`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/bookings/{bookingId}`.
2. Email spoofing: user with `email == 'haymalik70@gmail.com'` and `email_verified == false` attempting admin read/write.
3. Identity spoofing: user A creating a booking with `ownerUid == userB`.
4. Shadow field injection: creating or updating a booking with an extra `isAdminOverride: true` key.
5. ID poisoning: creating `/bookings/` with a 500-char or invalid-character ID (`bad/id!`).
6. Value poisoning: creating a booking with `patientName` > 120 chars or `patientAge` = 999.
7. Orphaned reference: creating a booking pointing to a non-existent `clinicId`.
8. Closed-clinic bypass: creating a booking for a clinic where `isClosed == true`.
9. State shortcutting: creating a booking directly with `status: 'completed'`.
10. Terminal state tampering: non-admin updating a `'completed'` or `'cancelled'` booking.
11. Non-admin modifying `paidAmount` or `queueNumber` via booking update.
12. Blanket scraping: non-admin listing all bookings without `ownerUid == request.auth.uid`.
