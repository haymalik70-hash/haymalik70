# Security Summary

This security and medical-data protection review covered the server API, authentication and session layer, Cloud Firestore schema validation rules, frontend data subscriptions, and patient report/QR rendering across the clinic management application.

## Key Safeguards Verified & Strengthened

1. **Strict Isolation of Staff Booking & Patient Medical Records**
   - Unauthenticated `POST /api/bookings` requests can no longer fall back silently to staff booking creation; requests without `bookingSource: 'public_portal'` now strictly require a verified session and `createBooking` role permission.
   - Public portal booking creation is CSRF-checked, IP rate-limited (`25` requests per `10` minutes), and strips internal staff attribution metadata (`createdById`, `createdByRole`, etc.) from the returned booking object.
   - Client-side Firestore room subscriptions (`subscribeToConfigFromFirestore(..., onRooms)`) are now disabled whenever the user is on the public portal or unauthenticated, keeping inpatient room records (`patientName`, `diagnosis`, `nationalId`, `patientPhone`, `address`) confined to authenticated staff sessions.

2. **Patient Lookup Enumeration & Abuse Protection**
   - Public lookup endpoints (`GET /api/bookings/lookup/:ref`, `GET /api/bookings/by-phone`, and `GET /api/inquiries/lookup`) now enforce IP-based sliding-window rate limiting (`30` requests per `10` minutes) and clean expired rate-limit entries to prevent unbounded memory growth.
   - All public booking responses pass through `toPublicBooking`, which removes `nationalId`, `address`, `medicalHistory`, `paidAmount`, `paymentNotes`, `completedAt`, and staff attribution fields.

3. **Authentication, Session Signing & CSRF Enforcement**
   - Passcodes (admin, settings, station-locked accounts, and editors) are salted per account and hashed with `crypto.scryptSync` (`64`-byte derived key) and verified via `crypto.timingSafeEqual`.
   - Session and settings tokens use `HMAC-SHA256` with `HttpOnly; Secure; SameSite=None; Partitioned` (HTTPS) / `HttpOnly; SameSite=Lax` (HTTP) cookies and explicit origin/`X-Requested-With` CSRF validation.
   - Added missing CSRF and setup rate-limit checks on `/api/auth/setup`, `/api/auth/login`, `/api/settings-auth/setup`, and `/api/settings-auth/verify`.

4. **HTTP Security Headers & Zero-Cache Policy for Medical APIs**
   - Disabled `X-Powered-By` and added global security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `X-Permitted-Cross-Domain-Policies: none`).
   - Enforced `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` on all `/api/*` routes so medical records, diagnoses, national IDs, and patient phone numbers are never persisted in browser or intermediary caches.

5. **Elimination of Direct DOM HTML Injection & Strict Input Escaping**
   - Replaced all `dangerouslySetInnerHTML` QR SVG injections in `NetworkStationsModal`, `ClinicLinkModal`, and `BookingBarcodeTicket` with PNG data URLs rendered through standard `<img>` elements.
   - Updated HTML escaping in `PatientReportModal` and `RoomReportModal` to escape single quotes (`&#39;`) alongside `&`, `<`, `>`, and `"`.

6. **Cloud Firestore Validation Rules & Environment Hygiene**
   - Updated `firebase-blueprint.json` and `firestore.rules` with schema validation (`isValidSystemRequirement`), immutable `id`/`createdAt` fields, server timestamp checks (`updatedAt == request.time`), and bounded `list` queries (`limit <= 200`) for `/systemRequirements/{reqId}`, linted cleanly with `npx eslint firestore.rules` and deployed via `DeployRules`.
   - Documented `INVENTORY_PASSWORD` and `SESSION_SECRET` in `.env.example` without storing live credentials.

---

## PoC Verification

1. **Unauthenticated Staff Booking Fallback Bypass (`POST /api/bookings`)**
   - **Original behavior**: Sending `POST /api/bookings` without cookies/Bearer token and omitting `bookingSource` bypassed authentication and created a booking under the fallback `'patient'` actor, returning the full document.
   - **Fix verification**: `server.ts` now enforces `hasValidCsrfCheck(req)` and rejects any request where `bookingSource !== 'public_portal'` without a verified session with HTTP `401`. Public portal requests require CSRF verification, are rate-limited, and return `toPublicBooking(newBooking)`.

2. **Unauthenticated Access to Protected System Update & Requirements APIs (`/api/system/requirements`)**
   - **Original behavior**: New institution requirements endpoints handle operational & security roadmaps.
   - **Fix verification**: `GET`, `POST`, `PATCH`, `DELETE /api/system/requirements*` and `POST /api/system/broadcast-refresh` require both `requireAdminAuth` and `requireSettingsAuth` (`X-Settings-Token`), returning `401` when unauthenticated and `403` for station-locked or settings-locked sessions.

3. **Unauthenticated Client Subscription to Inpatient Room Medical Records (`src/App.tsx`)**
   - **Original behavior**: `subscribeToConfigFromFirestore` always subscribed to `/rooms` even on `/book` or the login screen before authentication.
   - **Fix verification**: `App.tsx` now passes the `onRooms` callback only when `!isPublic && isAppAuthenticated`, preventing browser Firestore listeners from reading `/rooms` patient medical fields prior to login.

4. **Lookup Enumeration & Sensitive Data Caching (`GET /api/bookings/by-phone`, `/api/bookings/lookup/:ref`, `/api/inquiries/lookup`)**
   - **Original behavior**: Repeated public queries had no rate limit and no `Cache-Control: no-store` header.
   - **Fix verification**: Added IP rate-limiting (`30` requests / `10` min -> HTTP `429`) and `/api` `Cache-Control: no-store, no-cache, must-revalidate, private` headers, while keeping PII medical fields (`medicalHistory`, `nationalId`, `address`) stripped by `toPublicBooking`.

5. **Direct HTML Injection Sinks in QR Rendering (`NetworkStationsModal.tsx`, `ClinicLinkModal.tsx`, `BookingBarcodeTicket.tsx`)**
   - **Original behavior**: Four JSX blocks injected `qrSvg` strings via `dangerouslySetInnerHTML`.
   - **Fix verification**: Switched all four locations to `QRCode.toDataURL(...)` rendered via standard `<img src={qrDataUrl} />`. A codebase-wide search confirms zero remaining `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, or `document.write` sinks.
