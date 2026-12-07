import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : { projectId: '' };

const adminApp = firebaseConfig.projectId
  ? (getApps().length ? getApp() : initializeApp({ projectId: firebaseConfig.projectId }))
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

const QR_HMAC_KEY = process.env.QR_SIGNING_SECRET || crypto.randomBytes(32).toString('hex');
const OTP_SALT = crypto.randomBytes(16).toString('hex');

const BOOTSTRAPPED_ADMIN_EMAIL = 'hivefitnesscenter@gmail.com';
const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const FIRESTORE_BASE_URL = firebaseConfig.projectId
  ? `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${FIRESTORE_DB_ID}/documents`
  : '';

type PortalRole = 'admin' | 'staff' | 'client';
type LegacyOrPortalRole = PortalRole | 'trainer';
type LoginPortalChoice = 'client' | 'staff_portal';
type CheckInMethod = 'gps' | 'qr' | 'mobile_otp' | 'id_card' | 'manual';

const ROLE_LABELS: Record<PortalRole, string> = {
  admin: 'Admin',
  staff: 'Staff / Trainer',
  client: 'Client',
};

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  idToken?: string;
  verifiedRole?: PortalRole;
  verifiedPermissions?: string[];
  verifiedDesignation?: string;
}

interface OtpChallenge {
  key: string;
  mobile: string;
  otpHash: string;
  expiresAt: number;
  attemptsLeft: number;
  verifiedAt?: number;
}

const otpChallenges = new Map<string, OtpChallenge>();

function nowISTParts() {
  const now = new Date();
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const acceptanceDateIST = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(now);
  const acceptanceTimeIST = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hour12: false,
  }).format(now);
  const hourIST = Number(hourStr) % 24;
  return {
    dateKey,
    acceptanceDateIST,
    acceptanceTimeIST,
    timeZone: 'Asia/Kolkata (IST)',
    serverTimestampUtc: now.toISOString(),
    hourIST,
    epochMs: now.getTime(),
  };
}

function getClientIpAddress(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 72);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 72);
}

function normalizeMobile(mobile: string): string {
  return mobile.replace(/[^\d+]/g, '').trim();
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

function parseFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const arr = v.arrayValue as { values?: unknown[] };
    return (arr.values || []).map(parseFirestoreValue);
  }
  if ('mapValue' in v) {
    const mp = v.mapValue as { fields?: Record<string, unknown> };
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(mp.fields || {})) {
      out[k] = parseFirestoreValue(fv);
    }
    return out;
  }
  return undefined;
}

function parseFirestoreFields(docJson: { fields?: Record<string, unknown> }): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(docJson.fields || {})) {
    result[key] = parseFirestoreValue(val);
  }
  return result;
}

async function getFirestoreDoc(docPath: string, idToken: string): Promise<Record<string, unknown> | null> {
  if (!FIRESTORE_BASE_URL) {
    throw new Error('Firebase project configuration is missing.');
  }
  const resp = await fetch(`${FIRESTORE_BASE_URL}/${docPath}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`Firestore read failed (${resp.status}): ${text}`);
  }
  const json = (await resp.json()) as { fields?: Record<string, unknown> };
  return parseFirestoreFields(json);
}

async function queryCollectionEq(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken: string,
  limit = 10,
): Promise<Record<string, unknown>[]> {
  if (!FIRESTORE_BASE_URL) return [];
  const resp = await fetch(`${FIRESTORE_BASE_URL}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit,
      },
    }),
  });
  if (!resp.ok) return [];
  const rows = (await resp.json()) as Array<{ document?: { fields?: Record<string, unknown> } }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => parseFirestoreFields(r.document!));
}

function formatPortalMismatchError(actualRole: PortalRole, selectedPortal: LoginPortalChoice): string {
  if (selectedPortal === 'client') {
    return `${ROLE_LABELS[actualRole]} credentials cannot be used in Client Login. Use Admin / Staff Login instead.`;
  }
  return 'Client credentials cannot be used in Admin / Staff Login. Use Client Login / Registration instead.';
}

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || typeof header !== 'string' || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token || !adminAuth) {
      res.status(503).json({ error: 'Firebase authentication verification is not initialized.' });
      return;
    }
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified || !decoded.email) {
      res.status(403).json({ error: 'Verified email required before accessing HiveFitness.' });
      return;
    }
    req.authUser = decoded;
    req.idToken = token;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

async function resolveAuthenticatedRoleFromDb(
  authUser: DecodedIdToken,
  idToken: string,
): Promise<{
  exists: boolean;
  role: PortalRole | null;
  status: 'active' | 'suspended';
  permissions: string[];
  designation?: string;
  staffIdCode?: string;
  canViewMedicalHistory?: boolean;
  passwordResetRequired?: boolean;
}> {
  const uid = authUser.uid;
  const email = (authUser.email || '').trim().toLowerCase();
  const [userDoc, adminDoc] = await Promise.all([
    getFirestoreDoc(`users/${uid}`, idToken),
    getFirestoreDoc(`admins/${uid}`, idToken).catch(() => null),
  ]);

  if (userDoc) {
    const rawRole = String(userDoc.role || '') as LegacyOrPortalRole;
    const status = userDoc.status === 'suspended' ? 'suspended' : 'active';
    const permissions = Array.isArray(userDoc.permissions)
      ? userDoc.permissions.map((p) => String(p))
      : [];

    if (rawRole === 'admin') {
      const isTrustedAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL || adminDoc !== null;
      return {
        exists: true,
        role: isTrustedAdmin ? 'admin' : null,
        status,
        permissions,
        designation: 'Administrator',
      };
    }
    // Trainer accounts are unified under the 'staff' role with designation: 'Trainer'
    if (rawRole === 'staff' || rawRole === 'trainer') {
      return {
        exists: true,
        role: 'staff',
        status,
        permissions,
        designation: typeof userDoc.designation === 'string' && userDoc.designation
          ? userDoc.designation
          : rawRole === 'trainer'
            ? 'Trainer'
            : 'Staff',
        staffIdCode: typeof userDoc.staffIdCode === 'string' ? userDoc.staffIdCode : undefined,
        canViewMedicalHistory: Boolean(userDoc.canViewMedicalHistory),
        passwordResetRequired: Boolean(userDoc.passwordResetRequired),
      };
    }
    if (rawRole === 'client') {
      return {
        exists: true,
        role: 'client',
        status,
        permissions,
      };
    }
    return { exists: true, role: null, status, permissions };
  }

  if (email === BOOTSTRAPPED_ADMIN_EMAIL || adminDoc !== null) {
    return {
      exists: false,
      role: 'admin',
      status: 'active',
      permissions: [
        'clients',
        'memberships',
        'payments',
        'attendance',
        'id_cards',
        'workouts',
        'leave_requests',
        'reviews_view',
        'follow_ups',
        'notifications',
        'manual_override',
      ],
      designation: 'Administrator',
    };
  }

  return { exists: false, role: null, status: 'active', permissions: [] };
}

function requireRole(allowedRoles: PortalRole[], requiredStaffPerm?: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.authUser || !req.idToken) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const resolved = await resolveAuthenticatedRoleFromDb(req.authUser, req.idToken);
      if (!resolved.exists && resolved.role !== 'admin') {
        res.status(403).json({ error: 'User role profile not found.' });
        return;
      }
      if (resolved.status === 'suspended') {
        res.status(403).json({ error: 'Account is suspended.' });
        return;
      }
      if (!resolved.role) {
        res.status(403).json({ error: 'Your account role is not authorized for this action.' });
        return;
      }
      if (!allowedRoles.includes(resolved.role)) {
        res.status(403).json({ error: 'Forbidden: your role is not permitted to access this endpoint.' });
        return;
      }
      if (resolved.role === 'staff' && requiredStaffPerm && !resolved.permissions.includes(requiredStaffPerm)) {
        res.status(403).json({ error: `Forbidden: missing '${requiredStaffPerm}' permission.` });
        return;
      }
      req.verifiedRole = resolved.role;
      req.verifiedPermissions = resolved.permissions;
      req.verifiedDesignation = resolved.designation;
      next();
    } catch (err) {
      console.error('Role authorization error:', err);
      res.status(403).json({ error: 'Role verification failed.' });
    }
  };
}

function signQrPayload(payloadObj: { clientId: string; qrCodeToken: string; issuedAt: number }): string {
  const encoded = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', QR_HMAC_KEY).update(encoded).digest('base64url');
  return `HF1.${encoded}.${sig}`;
}

function verifyQrPayload(qrString: string): {
  valid: boolean;
  clientId?: string;
  qrCodeToken?: string;
  issuedAt?: number;
  format: 'signed' | 'token' | 'invalid';
} {
  if (typeof qrString !== 'string') return { valid: false, format: 'invalid' };
  const trimmed = qrString.trim();

  if (trimmed.startsWith('HF1.') || trimmed.startsWith('HIVE1.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 3) return { valid: false, format: 'invalid' };
    const [, encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', QR_HMAC_KEY).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, format: 'invalid' };
    }
    try {
      const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      if (typeof parsed.clientId !== 'string' || typeof parsed.qrCodeToken !== 'string') {
        return { valid: false, format: 'invalid' };
      }
      return {
        valid: true,
        format: 'signed',
        clientId: parsed.clientId,
        qrCodeToken: parsed.qrCodeToken,
        issuedAt: typeof parsed.issuedAt === 'number' ? parsed.issuedAt : undefined,
      };
    } catch {
      return { valid: false, format: 'invalid' };
    }
  }

  if (trimmed.startsWith('HF-TOKEN:') || trimmed.startsWith('HIVE-TOKEN:')) {
    const parts = trimmed.split(':');
    if (parts.length === 3 && /^[a-zA-Z0-9_-]{1,128}$/.test(parts[1]) && /^[a-zA-Z0-9_-]{8,256}$/.test(parts[2])) {
      return {
        valid: true,
        format: 'token',
        clientId: parts[1],
        qrCodeToken: parts[2],
      };
    }
  }

  return { valid: false, format: 'invalid' };
}

function computeHivePricing(originalAmount: number, applyDiscount: boolean, discountRatePercent = 0) {
  const safeOriginal = Math.max(0, Math.round(originalAmount * 100) / 100);
  const safePercent = applyDiscount ? Math.min(90, Math.max(0, discountRatePercent)) : 0;
  const discountAmount = Math.round(((safeOriginal * safePercent) / 100) * 100) / 100;
  const finalAmount = Math.max(0, Math.round((safeOriginal - discountAmount) * 100) / 100);
  return {
    originalAmount: safeOriginal,
    discountPercent: safePercent,
    discountAmount,
    finalAmount,
  };
}

function hashOtp(key: string, otp: string): string {
  return crypto.createHash('sha256').update(`${OTP_SALT}:${key}:${otp}`).digest('hex');
}

function maskMobile(mobile: string): string {
  const clean = mobile.replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'HiveFitness API' });
  });

  // Strict 2-Portal Server-Side Role Verification:
  // 1. 'client' -> Client Login / Registration ONLY
  // 2. 'staff_portal' -> Admin / Staff Login (Admin & Staff/Trainers ONLY; Clients rejected)
  app.post('/api/auth/verify-role', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { selectedPortal, selectedRole } = (req.body ?? {}) as {
        selectedPortal?: unknown;
        selectedRole?: unknown;
      };

      let portalChoice: LoginPortalChoice | null = null;
      if (selectedPortal === 'client' || selectedRole === 'client') {
        portalChoice = 'client';
      } else if (
        selectedPortal === 'staff_portal' ||
        selectedRole === 'admin' ||
        selectedRole === 'staff' ||
        selectedRole === 'trainer'
      ) {
        portalChoice = 'staff_portal';
      }

      if (!portalChoice) {
        res.status(400).json({ error: 'Invalid login portal. Select Client Login / Registration or Admin / Staff Login.' });
        return;
      }

      const authUser = req.authUser!;
      const idToken = req.idToken!;
      const email = (authUser.email || '').trim().toLowerCase();
      const resolved = await resolveAuthenticatedRoleFromDb(authUser, idToken);

      if (resolved.exists) {
        if (resolved.status === 'suspended') {
          res.status(403).json({
            authorized: false,
            error: 'This account is suspended. Contact the HiveFitness Administrator.',
          });
          return;
        }
        if (!resolved.role) {
          res.status(403).json({
            authorized: false,
            error: 'This account does not have an active role. Contact the Administrator.',
          });
          return;
        }

        const isAllowedInPortal =
          (portalChoice === 'client' && resolved.role === 'client') ||
          (portalChoice === 'staff_portal' && (resolved.role === 'admin' || resolved.role === 'staff'));

        if (!isAllowedInPortal) {
          res.status(403).json({
            authorized: false,
            assignedRole: resolved.role,
            error: formatPortalMismatchError(resolved.role, portalChoice),
          });
          return;
        }

        res.json({
          authorized: true,
          role: resolved.role,
          permissions: resolved.permissions,
          designation: resolved.designation,
          staffIdCode: resolved.staffIdCode,
          canViewMedicalHistory: resolved.canViewMedicalHistory,
          passwordResetRequired: resolved.passwordResetRequired,
        });
        return;
      }

      // First-time Bootstrapped Admin
      if (resolved.role === 'admin') {
        if (portalChoice !== 'staff_portal') {
          res.status(403).json({
            authorized: false,
            assignedRole: 'admin',
            error: formatPortalMismatchError('admin', portalChoice),
          });
          return;
        }
        res.json({
          authorized: true,
          role: 'admin',
          permissions: resolved.permissions,
          designation: 'Administrator',
        });
        return;
      }

      // Check Admin-created pending Staff / Trainer record or invite
      const [invites, staffMatches] = await Promise.all([
        queryCollectionEq('role_invites', 'email', email, idToken, 10),
        queryCollectionEq('staff', 'email', email, idToken, 5),
      ]);
      const pendingInvite = invites.find(
        (inv) => inv.status === 'pending' && (inv.role === 'staff' || inv.role === 'trainer'),
      );
      const activeOrClaimedInvite = invites.find(
        (inv) => (inv.status === 'pending' || inv.status === 'claimed') && (inv.role === 'staff' || inv.role === 'trainer'),
      );
      const activeStaffProfile = staffMatches.find((s) => s.status === 'active');

      if (portalChoice === 'staff_portal') {
        if (pendingInvite) {
          const perms = Array.isArray(pendingInvite.permissions)
            ? pendingInvite.permissions.map((p) => String(p))
            : [];
          res.json({
            authorized: true,
            role: 'staff',
            permissions: perms,
            designation:
              typeof pendingInvite.designation === 'string' && pendingInvite.designation
                ? pendingInvite.designation
                : pendingInvite.role === 'trainer'
                  ? 'Trainer'
                  : 'Staff',
            staffIdCode: typeof pendingInvite.staffIdCode === 'string' ? pendingInvite.staffIdCode : undefined,
            canViewMedicalHistory: Boolean(pendingInvite.canViewMedicalHistory),
          });
          return;
        }
        if (activeStaffProfile) {
          const perms = Array.isArray(activeStaffProfile.permissions)
            ? activeStaffProfile.permissions.map((p) => String(p))
            : [];
          res.json({
            authorized: true,
            role: 'staff',
            permissions: perms,
            designation: typeof activeStaffProfile.designation === 'string' ? activeStaffProfile.designation : 'Staff',
            staffIdCode: typeof activeStaffProfile.staffIdCode === 'string' ? activeStaffProfile.staffIdCode : undefined,
            canViewMedicalHistory: Boolean(activeStaffProfile.canViewMedicalHistory),
          });
          return;
        }
        res.status(403).json({
          authorized: false,
          error: `No Admin / Staff account found for ${authUser.email}. Staff and Trainer credentials are issued by the HiveFitness Administrator.`,
        });
        return;
      }

      // portalChoice === 'client'
      if (activeOrClaimedInvite || activeStaffProfile) {
        res.status(403).json({
          authorized: false,
          assignedRole: 'staff',
          error: formatPortalMismatchError('staff', 'client'),
        });
        return;
      }

      res.json({
        authorized: true,
        role: 'client',
        permissions: [],
      });
    } catch (err) {
      console.error('Role verification error:', err);
      res.status(500).json({ error: 'Unable to verify role permissions on server.' });
    }
  });

  // Registration Mobile OTP (used during self-registration before full portal access)
  app.post('/api/otp/registration/send', async (req: Request, res: Response) => {
    const { mobile, fullName } = (req.body ?? {}) as { mobile?: unknown; fullName?: unknown };
    if (typeof mobile !== 'string') {
      res.status(400).json({ error: 'Valid mobile number is required.' });
      return;
    }
    const normalized = normalizeMobile(mobile);
    if (normalized.length < 8 || normalized.length > 16) {
      res.status(400).json({ error: 'Enter a valid mobile number (8–15 digits).' });
      return;
    }

    const challengeKey = `reg:${normalized}`;
    const otp = String(crypto.randomInt(100000, 999999));
    const expiryMinutes = 5;
    const expiresAt = Date.now() + expiryMinutes * 60_000;

    otpChallenges.set(challengeKey, {
      key: challengeKey,
      mobile: normalized,
      otpHash: hashOtp(challengeKey, otp),
      expiresAt,
      attemptsLeft: 5,
    });

    const smsWebhook = process.env.OTP_SMS_WEBHOOK_URL || '';
    let dispatchedViaWebhook = false;
    if (smsWebhook && /^https?:\/\//i.test(smsWebhook)) {
      try {
        const resp = await fetch(smsWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobile: normalized,
            otp,
            memberName: typeof fullName === 'string' ? fullName.slice(0, 80) : 'Member',
            gymName: 'HiveFitness',
            expiresInMinutes: expiryMinutes,
          }),
        });
        dispatchedViaWebhook = resp.ok;
      } catch {
        dispatchedViaWebhook = false;
      }
    }

    res.json({
      sent: true,
      maskedMobile: maskMobile(normalized),
      expiresAt,
      expiryMinutes,
      deliveryMode: dispatchedViaWebhook ? 'sms_gateway' : 'verification_dispatch',
      previewOtp: dispatchedViaWebhook ? undefined : otp,
    });
  });

  app.post('/api/otp/registration/verify', (req: Request, res: Response) => {
    const { mobile, otp } = (req.body ?? {}) as { mobile?: unknown; otp?: unknown };
    if (typeof mobile !== 'string' || typeof otp !== 'string') {
      res.status(400).json({ verified: false, error: 'Mobile number and OTP are required.' });
      return;
    }
    const normalized = normalizeMobile(mobile);
    const challengeKey = `reg:${normalized}`;
    const challenge = otpChallenges.get(challengeKey);
    if (!challenge) {
      res.status(404).json({ verified: false, error: 'No active OTP request found. Tap Send Mobile OTP first.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(challengeKey);
      res.status(410).json({ verified: false, error: 'OTP expired. Request a new OTP.' });
      return;
    }
    if (challenge.attemptsLeft <= 0) {
      otpChallenges.delete(challengeKey);
      res.status(429).json({ verified: false, error: 'Too many failed OTP attempts. Request a new OTP.' });
      return;
    }

    const incomingHash = Buffer.from(hashOtp(challengeKey, otp.trim()), 'hex');
    const expectedHash = Buffer.from(challenge.otpHash, 'hex');
    const matches = incomingHash.length === expectedHash.length && crypto.timingSafeEqual(incomingHash, expectedHash);
    if (!matches) {
      challenge.attemptsLeft -= 1;
      res.status(401).json({
        verified: false,
        attemptsLeft: challenge.attemptsLeft,
        error: `Incorrect OTP. ${challenge.attemptsLeft} attempt(s) remaining.`,
      });
      return;
    }

    const verifiedAt = Date.now();
    challenge.verifiedAt = verifiedAt;
    const payload = Buffer.from(JSON.stringify({ mobile: normalized, verifiedAt }), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', QR_HMAC_KEY).update(payload).digest('base64url');

    res.json({
      verified: true,
      mobile: normalized,
      verifiedAt,
      verificationToken: `HFMOB.${payload}.${sig}`,
    });
  });

  // Authoritative IST/UTC timestamp + lawful IP capture for immutable digital agreement acceptance
  app.post('/api/agreements/capture-context', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), (req: AuthenticatedRequest, res: Response) => {
    const times = nowISTParts();
    res.json({
      ...times,
      ipAddress: getClientIpAddress(req),
    });
  });

  // Authoritative Client GPS Attendance Check-In Verification
  app.post('/api/attendance/client/checkin', requireFirebaseAuth, requireRole(['client']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { clientId, lat, lng, accuracyMeters } = (req.body ?? {}) as {
        clientId?: unknown;
        lat?: unknown;
        lng?: unknown;
        accuracyMeters?: unknown;
      };
      const times = nowISTParts();

      if (typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
        res.status(400).json({ allowed: false, error: 'Valid clientId is required.' });
        return;
      }
      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180 ||
        (lat === 0 && lng === 0)
      ) {
        res.status(400).json({ allowed: false, error: 'Valid device GPS coordinates are required for gym check-in.' });
        return;
      }
      if (typeof accuracyMeters === 'number' && (!Number.isFinite(accuracyMeters) || accuracyMeters < 0)) {
        res.status(400).json({ allowed: false, error: 'Invalid GPS accuracy telemetry rejected.' });
        return;
      }

      const [clientDoc, settingsDoc, todayAttendances] = await Promise.all([
        getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null),
        getFirestoreDoc('app_settings/global', req.idToken!).catch(() => null),
        queryCollectionEq('attendance', 'clientId', clientId, req.idToken!, 25),
      ]);

      if (!clientDoc || clientDoc.userId !== req.authUser!.uid) {
        res.status(403).json({ allowed: false, error: 'Client profile ownership verification failed.' });
        return;
      }

      const membershipStatus = String(clientDoc.membershipStatus || 'pending');
      const expiryDate = String(clientDoc.membershipExpiryDate || '');
      if (membershipStatus === 'expired' || (expiryDate && expiryDate < times.dateKey)) {
        res.status(403).json({
          allowed: false,
          error: `Check-in blocked: Your membership expired on ${expiryDate || 'record'}. Please renew to access the gym.`,
        });
        return;
      }
      if (membershipStatus !== 'active') {
        res.status(403).json({
          allowed: false,
          error: `Check-in blocked: Membership status is ${membershipStatus.toUpperCase()}.`,
        });
        return;
      }

      const existingOpenToday = todayAttendances.find(
        (rec) => rec.dateKey === times.dateKey && rec.status === 'checked_in',
      );
      if (existingOpenToday) {
        res.status(409).json({
          allowed: false,
          error: 'You are already checked in today. Please check out before starting a new session.',
        });
        return;
      }

      const gymLat = typeof settingsDoc?.gymLat === 'number' ? settingsDoc.gymLat : null;
      const gymLng = typeof settingsDoc?.gymLng === 'number' ? settingsDoc.gymLng : null;
      const gymRadiusMeters = Math.max(5, Number(settingsDoc?.gymRadiusMeters) || 10);

      if (gymLat === null || gymLng === null) {
        res.status(403).json({
          allowed: false,
          error: 'Gym GPS coordinates are not configured yet. Ask the HiveFitness Admin to set Gym Location in Admin Settings.',
        });
        return;
      }

      const distanceMeters = haversineMeters(lat, lng, gymLat, gymLng);
      if (distanceMeters > gymRadiusMeters) {
        res.status(403).json({
          allowed: false,
          distanceMeters,
          allowedRadiusMeters: gymRadiusMeters,
          error: `Check-in blocked: You are ${Math.round(distanceMeters)}m away from HiveFitness (must be within ${gymRadiusMeters}m of the gym).`,
        });
        return;
      }

      res.json({
        allowed: true,
        distanceMeters,
        allowedRadiusMeters: gymRadiusMeters,
        dateKey: times.dateKey,
        checkInTime: times.acceptanceTimeIST,
        serverTimestampUtc: times.serverTimestampUtc,
      });
    } catch (err) {
      console.error('Client GPS check-in validation error:', err);
      res.status(500).json({ allowed: false, error: 'Unable to validate GPS attendance on server.' });
    }
  });

  // Authoritative Client GPS Attendance Check-Out Verification
  app.post('/api/attendance/client/checkout', requireFirebaseAuth, requireRole(['client']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { clientId, lat, lng } = (req.body ?? {}) as {
        clientId?: unknown;
        lat?: unknown;
        lng?: unknown;
      };
      const times = nowISTParts();

      if (typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
        res.status(400).json({ allowed: false, error: 'Valid clientId is required.' });
        return;
      }
      if (
        typeof lat !== 'number' ||
        typeof lng !== 'number' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180 ||
        (lat === 0 && lng === 0)
      ) {
        res.status(400).json({ allowed: false, error: 'Valid device GPS coordinates are required for gym check-out.' });
        return;
      }

      const [clientDoc, settingsDoc] = await Promise.all([
        getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null),
        getFirestoreDoc('app_settings/global', req.idToken!).catch(() => null),
      ]);
      if (!clientDoc || clientDoc.userId !== req.authUser!.uid) {
        res.status(403).json({ allowed: false, error: 'Client profile ownership verification failed.' });
        return;
      }

      const gymLat = typeof settingsDoc?.gymLat === 'number' ? settingsDoc.gymLat : null;
      const gymLng = typeof settingsDoc?.gymLng === 'number' ? settingsDoc.gymLng : null;
      const gymRadiusMeters = Math.max(5, Number(settingsDoc?.gymRadiusMeters) || 10);

      if (gymLat === null || gymLng === null) {
        res.status(403).json({
          allowed: false,
          error: 'Gym GPS coordinates are not configured yet. Ask Admin to set Gym Location.',
        });
        return;
      }

      const distanceMeters = haversineMeters(lat, lng, gymLat, gymLng);
      if (distanceMeters > gymRadiusMeters) {
        res.status(403).json({
          allowed: false,
          distanceMeters,
          allowedRadiusMeters: gymRadiusMeters,
          error: `Check-out blocked: You are ${Math.round(distanceMeters)}m away from HiveFitness (must be within ${gymRadiusMeters}m).`,
        });
        return;
      }

      res.json({
        allowed: true,
        distanceMeters,
        allowedRadiusMeters: gymRadiusMeters,
        dateKey: times.dateKey,
        checkOutTime: times.acceptanceTimeIST,
        serverTimestampUtc: times.serverTimestampUtc,
      });
    } catch (err) {
      console.error('Client GPS check-out validation error:', err);
      res.status(500).json({ allowed: false, error: 'Unable to validate GPS check-out on server.' });
    }
  });

  // Authoritative Server Time for Staff / Trainer Check-In & Check-Out
  app.post('/api/attendance/staff/context', requireFirebaseAuth, requireRole(['admin', 'staff']), (_req: AuthenticatedRequest, res: Response) => {
    const times = nowISTParts();
    res.json({
      dateKey: times.dateKey,
      timeIST: times.acceptanceTimeIST,
      serverTimestampUtc: times.serverTimestampUtc,
      epochMs: times.epochMs,
    });
  });

  // Server validation for Daily Weight Tracking (Today only, Check-In morning window configurable by Admin)
  app.post('/api/weights/validate-context', requireFirebaseAuth, requireRole(['client']), async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { slot } = (req.body ?? {}) as { slot?: unknown };
      if (slot !== 'check_in' && slot !== 'check_out') {
        res.status(400).json({ allowed: false, error: 'Slot must be check_in or check_out.' });
        return;
      }
      const settingsDoc = await getFirestoreDoc('app_settings/global', req.idToken!).catch(() => null);
      const times = nowISTParts();
      const windowStartHour = Math.min(23, Math.max(0, Number(settingsDoc?.morningWeightStartHour ?? 6)));
      const windowEndHour = Math.min(23, Math.max(windowStartHour, Number(settingsDoc?.morningWeightEndHour ?? 12)));

      if (slot === 'check_in') {
        const withinWindow = times.hourIST >= windowStartHour && times.hourIST < windowEndHour;
        if (!withinWindow) {
          res.status(403).json({
            allowed: false,
            dateKey: times.dateKey,
            timeIST: times.acceptanceTimeIST,
            serverTimestampUtc: times.serverTimestampUtc,
            hourIST: times.hourIST,
            windowStartHour,
            windowEndHour,
            error: `Check-In weight entry is only allowed during the configured morning window (${windowStartHour}:00 – ${windowEndHour}:00 IST).`,
          });
          return;
        }
      }

      res.json({
        allowed: true,
        dateKey: times.dateKey,
        timeIST: times.acceptanceTimeIST,
        serverTimestampUtc: times.serverTimestampUtc,
        hourIST: times.hourIST,
        windowStartHour,
        windowEndHour,
      });
    } catch (err) {
      console.error('Weight context validation error:', err);
      res.status(500).json({ allowed: false, error: 'Unable to validate server weight window.' });
    }
  });

  // Sign member QR pass payload — strictly blocked unless agreementAccepted && qrActive && entryAccessActive!
  app.post('/api/qr/sign', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), async (req: AuthenticatedRequest, res: Response) => {
    const { clientId, qrCodeToken } = req.body ?? {};
    if (
      typeof clientId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId) ||
      typeof qrCodeToken !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,256}$/.test(qrCodeToken)
    ) {
      res.status(400).json({ error: 'Invalid or unactivated member QR credentials.' });
      return;
    }

    const clientDoc = await getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null);
    if (!clientDoc) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }
    if (req.verifiedRole === 'client' && clientDoc.userId !== req.authUser!.uid) {
      res.status(403).json({ error: 'Forbidden: members may only generate their own QR pass.' });
      return;
    }
    if (clientDoc.agreementAccepted !== true || clientDoc.qrActive !== true || clientDoc.entryAccessActive !== true) {
      res.status(403).json({
        error: 'QR Code cannot be activated before payment confirmation and Membership Agreement acceptance.',
      });
      return;
    }
    if (clientDoc.qrCodeToken !== qrCodeToken) {
      res.status(403).json({ error: 'QR token mismatch or revoked.' });
      return;
    }

    const signedPayload = signQrPayload({
      clientId,
      qrCodeToken,
      issuedAt: Date.now(),
    });
    res.json({
      signedPayload,
      fallbackToken: `HF-TOKEN:${clientId}:${qrCodeToken}`,
    });
  });

  // Verify scanned QR payload
  app.post('/api/qr/verify', requireFirebaseAuth, requireRole(['admin', 'staff'], 'attendance'), (req: AuthenticatedRequest, res: Response) => {
    const { qrPayload } = req.body ?? {};
    if (typeof qrPayload !== 'string' || qrPayload.length > 1024) {
      res.status(400).json({ error: 'Invalid QR payload.' });
      return;
    }

    const result = verifyQrPayload(qrPayload);
    if (!result.valid) {
      res.status(422).json({ valid: false, error: 'QR signature verification failed or unrecognized format.' });
      return;
    }

    res.json({
      valid: true,
      format: result.format,
      clientId: result.clientId,
      qrCodeToken: result.qrCodeToken,
      issuedAt: result.issuedAt ?? null,
    });
  });

  // Send OTP to registered mobile number for reception check-in
  app.post('/api/otp/send', requireFirebaseAuth, requireRole(['admin', 'staff'], 'attendance'), async (req: AuthenticatedRequest, res: Response) => {
    const { clientId } = req.body ?? {};
    if (typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
      res.status(400).json({ error: 'Valid clientId required.' });
      return;
    }

    const [clientDoc, settingsDoc] = await Promise.all([
      getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null),
      getFirestoreDoc('app_settings/global', req.idToken!).catch(() => null),
    ]);

    if (!clientDoc) {
      res.status(404).json({ error: 'Member record not found.' });
      return;
    }
    if (clientDoc.agreementAccepted !== true || clientDoc.mobileVerificationActive !== true) {
      res.status(403).json({
        error: 'Agreement Not Accepted: Mobile number verification is not activated until Membership Agreement acceptance.',
      });
      return;
    }
    if (clientDoc.membershipStatus === 'suspended' || clientDoc.membershipStatus === 'cancelled') {
      res.status(403).json({
        error: `Membership Suspended: Cannot dispatch OTP while account status is ${String(clientDoc.membershipStatus).toUpperCase()}.`,
      });
      return;
    }

    const expiryMinutes = Math.min(30, Math.max(1, Number(settingsDoc?.otpExpiryMinutes) || 5));
    const maxAttempts = Math.min(10, Math.max(1, Number(settingsDoc?.otpMaxAttempts) || 3));
    const otp = String(crypto.randomInt(100000, 999999));
    const expiresAt = Date.now() + expiryMinutes * 60_000;
    const mobile = String(clientDoc.mobile || '');

    otpChallenges.set(clientId, {
      key: clientId,
      mobile,
      otpHash: hashOtp(clientId, otp),
      expiresAt,
      attemptsLeft: maxAttempts,
    });

    const smsWebhook = process.env.OTP_SMS_WEBHOOK_URL || '';
    let dispatchedViaWebhook = false;
    if (smsWebhook && /^https?:\/\//i.test(smsWebhook)) {
      try {
        const resp = await fetch(smsWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobile,
            otp,
            memberName: clientDoc.fullName,
            gymName: 'HiveFitness',
            expiresInMinutes: expiryMinutes,
          }),
        });
        dispatchedViaWebhook = resp.ok;
      } catch {
        dispatchedViaWebhook = false;
      }
    }

    res.json({
      sent: true,
      maskedMobile: maskMobile(mobile),
      expiresAt,
      expiryMinutes,
      maxAttempts,
      deliveryMode: dispatchedViaWebhook ? 'sms_gateway' : 'reception_dispatch',
      previewOtp: dispatchedViaWebhook ? undefined : otp,
    });
  });

  // Verify OTP entered by member at reception
  app.post('/api/otp/verify', requireFirebaseAuth, requireRole(['admin', 'staff'], 'attendance'), (req: AuthenticatedRequest, res: Response) => {
    const { clientId, otp } = req.body ?? {};
    if (typeof clientId !== 'string' || typeof otp !== 'string') {
      res.status(400).json({ error: 'clientId and OTP are required.' });
      return;
    }
    const challenge = otpChallenges.get(clientId);
    if (!challenge) {
      res.status(404).json({ verified: false, error: 'No active OTP challenge found. Send a new OTP first.' });
      return;
    }
    if (Date.now() > challenge.expiresAt) {
      otpChallenges.delete(clientId);
      res.status(410).json({ verified: false, error: 'OTP expired. Please generate a new OTP.' });
      return;
    }
    if (challenge.attemptsLeft <= 0) {
      otpChallenges.delete(clientId);
      res.status(429).json({ verified: false, error: 'Maximum OTP attempts exceeded. Request a fresh OTP.' });
      return;
    }

    const incomingHash = Buffer.from(hashOtp(clientId, otp.trim()), 'hex');
    const expectedHash = Buffer.from(challenge.otpHash, 'hex');
    const matches = incomingHash.length === expectedHash.length && crypto.timingSafeEqual(incomingHash, expectedHash);

    if (!matches) {
      challenge.attemptsLeft -= 1;
      if (challenge.attemptsLeft <= 0) {
        otpChallenges.delete(clientId);
        res.status(429).json({
          verified: false,
          attemptsLeft: 0,
          error: 'Verification Failed: Maximum OTP attempts reached. Send a new OTP.',
        });
        return;
      }
      res.status(401).json({
        verified: false,
        attemptsLeft: challenge.attemptsLeft,
        error: `Invalid OTP. ${challenge.attemptsLeft} attempt(s) remaining.`,
      });
      return;
    }

    challenge.verifiedAt = Date.now();
    res.json({
      verified: true,
      clientId,
      verifiedAt: challenge.verifiedAt,
    });
  });

  // Authoritative 7-Gate Gym Entry Validation on Server (Reception / Staff / Admin)
  app.post('/api/checkin/validate', requireFirebaseAuth, requireRole(['admin', 'staff']), async (req: AuthenticatedRequest, res: Response) => {
    const { clientId, method, qrPayload, cardId, reason } = (req.body ?? {}) as {
      clientId?: string;
      method?: CheckInMethod;
      qrPayload?: string;
      cardId?: string;
      reason?: string;
    };

    const times = nowISTParts();

    if (!clientId || typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
      res.status(400).json({
        allowed: false,
        outcome: 'Verification Failed',
        message: 'Invalid member ID.',
        ...times,
      });
      return;
    }

    if (method !== 'qr' && method !== 'mobile_otp' && method !== 'id_card' && method !== 'manual') {
      res.status(400).json({
        allowed: false,
        outcome: 'Verification Failed',
        message: 'Unsupported check-in method.',
        ...times,
      });
      return;
    }

    const [clientDoc, settingsDoc] = await Promise.all([
      getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null),
      getFirestoreDoc('app_settings/global', req.idToken!).catch(() => null),
    ]);

    if (!clientDoc) {
      res.status(404).json({
        allowed: false,
        outcome: 'Verification Failed',
        message: 'Member profile does not exist.',
        ...times,
      });
      return;
    }

    const requiredAgreementVersion = String(settingsDoc?.activeAgreementVersion || 'HF-MA-V2.0');
    const membershipStatus = String(clientDoc.membershipStatus || 'pending');
    const paymentStatus = String(clientDoc.paymentStatus || (membershipStatus === 'active' ? 'completed' : 'pending'));
    const expiryDate = String(clientDoc.membershipExpiryDate || '');

    if (membershipStatus === 'suspended' || membershipStatus === 'cancelled' || membershipStatus === 'frozen') {
      res.json({
        allowed: false,
        outcome: 'Membership Suspended',
        message: `Entry blocked: member account is ${membershipStatus.toUpperCase()}.`,
        ...times,
      });
      return;
    }

    if (clientDoc.agreementAccepted !== true || clientDoc.entryAccessActive !== true) {
      res.json({
        allowed: false,
        outcome: 'Agreement Not Accepted',
        message: 'Entry blocked: Membership Agreement has not been accepted.',
        ...times,
      });
      return;
    }
    if (clientDoc.acceptedAgreementVersion && clientDoc.acceptedAgreementVersion !== requiredAgreementVersion) {
      res.json({
        allowed: false,
        outcome: 'Agreement Not Accepted',
        message: `Entry blocked: updated Membership Agreement (${requiredAgreementVersion}) must be accepted.`,
        ...times,
      });
      return;
    }

    if (paymentStatus !== 'completed') {
      res.json({
        allowed: false,
        outcome: 'Payment Pending',
        message: `Entry blocked: payment status is ${paymentStatus.toUpperCase()}.`,
        ...times,
      });
      return;
    }

    if (membershipStatus === 'expired' || (expiryDate && expiryDate < times.dateKey)) {
      res.json({
        allowed: false,
        outcome: 'Membership Expired',
        message: `Entry blocked: membership expired on ${expiryDate || 'record'}.`,
        ...times,
      });
      return;
    }
    if (membershipStatus !== 'active') {
      res.json({
        allowed: false,
        outcome: 'Verification Failed',
        message: `Entry blocked: membership status is ${membershipStatus.toUpperCase()}.`,
        ...times,
      });
      return;
    }

    if (method === 'qr') {
      if (clientDoc.qrActive !== true) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'QR verification failed: member QR access is deactivated or revoked.',
          ...times,
        });
        return;
      }
      const qrCheck = verifyQrPayload(String(qrPayload || ''));
      if (!qrCheck.valid || qrCheck.clientId !== clientId || qrCheck.qrCodeToken !== clientDoc.qrCodeToken) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'QR verification failed: invalid signature or revoked QR token.',
          ...times,
        });
        return;
      }
    } else if (method === 'mobile_otp') {
      if (clientDoc.mobileVerificationActive !== true) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Mobile OTP verification is not active for this member.',
          ...times,
        });
        return;
      }
      const challenge = otpChallenges.get(clientId);
      if (!challenge || !challenge.verifiedAt || Date.now() - challenge.verifiedAt > 120_000) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'OTP verification required before entry.',
          ...times,
        });
        return;
      }
      otpChallenges.delete(clientId);
    } else if (method === 'id_card') {
      if (!cardId || !/^[a-zA-Z0-9_-]{1,128}$/.test(cardId)) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Valid Physical ID Card identifier required.',
          ...times,
        });
        return;
      }
      const cardDoc = await getFirestoreDoc(`physical_id_cards/${cardId}`, req.idToken!).catch(() => null);
      if (!cardDoc || cardDoc.clientId !== clientId) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Physical ID Card does not match this member record.',
          ...times,
        });
        return;
      }
      if (cardDoc.status !== 'active') {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: `Physical ID Card blocked: card status is ${String(cardDoc.status).toUpperCase()}.`,
          ...times,
        });
        return;
      }
      if (cardDoc.qrCodeToken !== clientDoc.qrCodeToken) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Physical ID Card token is outdated or deactivated.',
          ...times,
        });
        return;
      }
    } else if (method === 'manual') {
      const canManual =
        req.verifiedRole === 'admin' ||
        (req.verifiedRole === 'staff' &&
          (req.verifiedPermissions?.includes('manual_override') || req.verifiedPermissions?.includes('attendance')));
      if (!canManual) {
        res.status(403).json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Staff member lacks manual reception verification permission.',
          ...times,
        });
        return;
      }
      if (!reason || typeof reason !== 'string' || reason.trim().length < 3) {
        res.json({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Manual check-in requires a documented reception verification reason.',
          ...times,
        });
        return;
      }
    }

    res.json({
      allowed: true,
      outcome: 'Entry Allowed',
      message: `Entry Allowed for ${String(clientDoc.fullName)} via ${method.replace('_', ' ').toUpperCase()}.`,
      ...times,
    });
  });

  // Authoritative server-side pricing calculation
  app.post('/api/payments/calculate', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), (req: AuthenticatedRequest, res: Response) => {
    const { originalAmount, applyHiveDiscount, discountPercent } = req.body ?? {};
    if (typeof originalAmount !== 'number' || !Number.isFinite(originalAmount) || originalAmount < 0 || originalAmount > 1000000) {
      res.status(400).json({ error: 'Invalid originalAmount.' });
      return;
    }
    const rate = typeof discountPercent === 'number' && Number.isFinite(discountPercent) ? discountPercent : 0;
    const pricing = computeHivePricing(originalAmount, Boolean(applyHiveDiscount) || rate > 0, rate);
    res.json(pricing);
  });

  // Check Razorpay gateway readiness without exposing secret
  app.get('/api/payments/razorpay-status', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), (_req: AuthenticatedRequest, res: Response) => {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    const configured = Boolean(keyId && keySecret);
    res.json({
      configured,
      keyId: configured ? keyId : null,
    });
  });

  // Create Razorpay order on server
  app.post('/api/payments/create-order', requireFirebaseAuth, requireRole(['admin', 'staff', 'client'], 'payments'), async (req: AuthenticatedRequest, res: Response) => {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    if (!keyId || !keySecret) {
      res.status(503).json({
        error: 'Card Payment Gateway requires RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets. You can use UPI / Google Pay in the meantime.',
      });
      return;
    }

    const { originalAmount, applyHiveDiscount, discountPercent, currency, receipt, notes } = req.body ?? {};
    if (typeof originalAmount !== 'number' || !Number.isFinite(originalAmount) || originalAmount <= 0 || originalAmount > 1000000) {
      res.status(400).json({ error: 'Invalid originalAmount.' });
      return;
    }

    if (req.verifiedRole === 'client' && notes && typeof notes === 'object' && notes.clientId) {
      const clientId = String(notes.clientId);
      if (/^[a-zA-Z0-9_-]{1,128}$/.test(clientId)) {
        const clientDoc = await getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null);
        if (!clientDoc || clientDoc.userId !== req.authUser!.uid) {
          res.status(403).json({ error: 'Forbidden: members may only initiate payments for their own profile.' });
          return;
        }
      }
    }

    const pricing = computeHivePricing(
      originalAmount,
      Boolean(applyHiveDiscount) || (typeof discountPercent === 'number' && discountPercent > 0),
      typeof discountPercent === 'number' ? discountPercent : 0,
    );

    const amountInPaise = Math.round(pricing.finalAmount * 100);
    if (amountInPaise < 100) {
      res.status(400).json({ error: 'Order amount must be at least 1.00 currency unit.' });
      return;
    }

    try {
      const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const rzpResponse = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: typeof currency === 'string' && currency.length === 3 ? currency.toUpperCase() : 'INR',
          receipt: typeof receipt === 'string' ? receipt.slice(0, 40) : `HF-${Date.now()}`,
          notes: typeof notes === 'object' && notes !== null ? {
            clientId: String(notes.clientId || '').slice(0, 64),
            planId: String(notes.planId || '').slice(0, 64),
            uid: req.authUser?.uid || '',
          } : { uid: req.authUser?.uid || '' },
        }),
      });

      const orderData = await rzpResponse.json();
      if (!rzpResponse.ok) {
        res.status(rzpResponse.status).json({ error: orderData?.error?.description || 'Failed to create payment order.' });
        return;
      }

      res.json({
        orderId: orderData.id,
        amount: orderData.amount,
        currency: orderData.currency,
        keyId,
        pricing,
      });
    } catch (err) {
      console.error('Razorpay order error:', err);
      res.status(502).json({ error: 'Unable to reach Razorpay order API.' });
    }
  });

  // Verify Razorpay checkout signature via HMAC-SHA256
  app.post('/api/payments/verify', requireFirebaseAuth, requireRole(['admin', 'staff', 'client'], 'payments'), (req: AuthenticatedRequest, res: Response) => {
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    if (!keySecret) {
      res.status(503).json({ error: 'Payment gateway secret is not configured on the server.' });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
    if (
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_signature !== 'string'
    ) {
      res.status(400).json({ error: 'Missing payment verification fields.' });
      return;
    }

    const generated = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const sigBuf = Buffer.from(razorpay_signature);
    const genBuf = Buffer.from(generated);
    if (sigBuf.length !== genBuf.length || !crypto.timingSafeEqual(sigBuf, genBuf)) {
      res.status(400).json({ verified: false, error: 'Payment signature verification failed.' });
      return;
    }

    res.json({
      verified: true,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HiveFitness server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HiveFitness server:', err);
  process.exit(1);
});
