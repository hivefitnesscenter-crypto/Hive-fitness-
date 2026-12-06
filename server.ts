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

const BOOTSTRAPPED_ADMIN_EMAIL = 'hivefitnesscenter@gmail.com';
const FIRESTORE_DB_ID = firebaseConfig.firestoreDatabaseId || '(default)';
const FIRESTORE_BASE_URL = firebaseConfig.projectId
  ? `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${FIRESTORE_DB_ID}/documents`
  : '';

type PortalRole = 'admin' | 'client' | 'staff';

const ROLE_LABELS: Record<PortalRole, string> = {
  admin: 'Admin',
  client: 'Client',
  staff: 'Staff',
};

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
  idToken?: string;
  verifiedRole?: PortalRole;
  verifiedPermissions?: string[];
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

async function queryRoleInvitesByEmail(email: string, idToken: string): Promise<Record<string, unknown>[]> {
  if (!FIRESTORE_BASE_URL) return [];
  const resp = await fetch(`${FIRESTORE_BASE_URL}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'role_invites' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'email' },
            op: 'EQUAL',
            value: { stringValue: email.toLowerCase() },
          },
        },
        limit: 10,
      },
    }),
  });
  if (!resp.ok) {
    return [];
  }
  const rows = (await resp.json()) as Array<{ document?: { fields?: Record<string, unknown> } }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => parseFirestoreFields(r.document!));
}

function formatWrongRoleError(actualRole: string, selectedRole: PortalRole): string {
  const actualLabel =
    actualRole === 'admin'
      ? 'Admin'
      : actualRole === 'staff'
        ? 'Staff'
        : actualRole === 'client'
          ? 'Client'
          : actualRole.toUpperCase();
  const selectedLabel = ROLE_LABELS[selectedRole];
  return `${actualLabel} credentials cannot be used in the ${selectedLabel} login portal. Use ${actualLabel} Login instead.`;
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
      res.status(403).json({ error: 'Verified email required.' });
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
  role: PortalRole | 'trainer' | null;
  status: 'active' | 'suspended';
  permissions: string[];
}> {
  const uid = authUser.uid;
  const email = (authUser.email || '').trim().toLowerCase();
  const [userDoc, adminDoc] = await Promise.all([
    getFirestoreDoc(`users/${uid}`, idToken),
    getFirestoreDoc(`admins/${uid}`, idToken).catch(() => null),
  ]);

  if (userDoc) {
    const rawRole = String(userDoc.role || '');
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
      };
    }
    if (rawRole === 'staff' || rawRole === 'client' || rawRole === 'trainer') {
      return { exists: true, role: rawRole, status, permissions };
    }
    return { exists: true, role: null, status, permissions };
  }

  if (email === BOOTSTRAPPED_ADMIN_EMAIL || adminDoc !== null) {
    return {
      exists: false,
      role: 'admin',
      status: 'active',
      permissions: ['clients', 'memberships', 'payments', 'attendance', 'follow_ups', 'notifications'],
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
      if (resolved.role !== 'admin' && resolved.role !== 'client' && resolved.role !== 'staff') {
        res.status(403).json({ error: 'Your account role is not authorized for this action.' });
        return;
      }
      if (!allowedRoles.includes(resolved.role)) {
        res.status(403).json({ error: 'Forbidden: your role is not permitted to access this endpoint.' });
        return;
      }
      if (resolved.role === 'staff' && requiredStaffPerm && !resolved.permissions.includes(requiredStaffPerm)) {
        res.status(403).json({ error: `Forbidden: missing '${requiredStaffPerm}' staff permission.` });
        return;
      }
      req.verifiedRole = resolved.role;
      req.verifiedPermissions = resolved.permissions;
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
  return `HIVE1.${encoded}.${sig}`;
}

function verifyQrPayload(qrString: string): { valid: boolean; clientId?: string; qrCodeToken?: string; issuedAt?: number; format: 'signed' | 'token' | 'invalid' } {
  if (typeof qrString !== 'string') return { valid: false, format: 'invalid' };
  const trimmed = qrString.trim();

  if (trimmed.startsWith('HIVE1.')) {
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

  // Fallback for static printed member token format: HIVE-TOKEN:<clientId>:<qrCodeToken>
  if (trimmed.startsWith('HIVE-TOKEN:')) {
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

function computeHivePricing(originalAmount: number, applyHiveDiscount: boolean, discountRatePercent = 10) {
  const safeOriginal = Math.max(0, Math.round(originalAmount * 100) / 100);
  const safePercent = applyHiveDiscount ? Math.min(50, Math.max(0, discountRatePercent)) : 0;
  const discountAmount = Math.round((safeOriginal * safePercent) / 100 * 100) / 100;
  const finalAmount = Math.max(0, Math.round((safeOriginal - discountAmount) * 100) / 100);
  return {
    originalAmount: safeOriginal,
    discountPercent: safePercent,
    discountAmount,
    finalAmount,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'HIVE FITNESS API' });
  });

  // Strict server-side role verification against selected login portal
  app.post('/api/auth/verify-role', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { selectedRole } = req.body ?? {};
      if (selectedRole !== 'admin' && selectedRole !== 'client' && selectedRole !== 'staff') {
        res.status(400).json({ error: 'Invalid login portal. Select Admin, Client, or Staff.' });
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
            error: 'This account is suspended. Contact the HIVE FITNESS Administrator.',
          });
          return;
        }
        if (!resolved.role || resolved.role === 'trainer') {
          res.status(403).json({
            authorized: false,
            error: 'This account does not have an active Admin, Client, or Staff role. Contact the Administrator.',
          });
          return;
        }
        if (resolved.role !== selectedRole) {
          res.status(403).json({
            authorized: false,
            assignedRole: resolved.role,
            error: formatWrongRoleError(resolved.role, selectedRole),
          });
          return;
        }
        res.json({
          authorized: true,
          role: resolved.role,
          permissions: resolved.permissions,
        });
        return;
      }

      // First-time sign-in (user profile not yet written)
      if (resolved.role === 'admin') {
        if (selectedRole !== 'admin') {
          res.status(403).json({
            authorized: false,
            assignedRole: 'admin',
            error: formatWrongRoleError('admin', selectedRole),
          });
          return;
        }
        res.json({
          authorized: true,
          role: 'admin',
          permissions: resolved.permissions,
        });
        return;
      }

      if (selectedRole === 'admin') {
        res.status(403).json({
          authorized: false,
          error: 'Unauthorized: Only authorized Admin accounts can sign in to Admin Login.',
        });
        return;
      }

      const invites = await queryRoleInvitesByEmail(email, idToken);
      const pendingStaffInvite = invites.find((inv) => inv.status === 'pending' && inv.role === 'staff');
      const activeOrClaimedStaffInvite = invites.find(
        (inv) => (inv.status === 'pending' || inv.status === 'claimed') && inv.role === 'staff',
      );

      if (selectedRole === 'staff') {
        if (!pendingStaffInvite) {
          res.status(403).json({
            authorized: false,
            error: `No active Staff invitation found for ${authUser.email}. Ask the Admin to invite you in Staff Management.`,
          });
          return;
        }
        const perms = Array.isArray(pendingStaffInvite.permissions)
          ? pendingStaffInvite.permissions.map((p) => String(p))
          : [];
        res.json({
          authorized: true,
          role: 'staff',
          permissions: perms,
        });
        return;
      }

      // selectedRole === 'client'
      if (activeOrClaimedStaffInvite) {
        res.status(403).json({
          authorized: false,
          assignedRole: 'staff',
          error: formatWrongRoleError('staff', 'client'),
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

  // Sign client QR attendance card payload (Admin, Staff, or owning Client)
  app.post('/api/qr/sign', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), async (req: AuthenticatedRequest, res: Response) => {
    const { clientId, qrCodeToken } = req.body ?? {};
    if (
      typeof clientId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(clientId) ||
      typeof qrCodeToken !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,256}$/.test(qrCodeToken)
    ) {
      res.status(400).json({ error: 'Invalid clientId or qrCodeToken.' });
      return;
    }

    if (req.verifiedRole === 'client') {
      const clientDoc = await getFirestoreDoc(`clients/${clientId}`, req.idToken!).catch(() => null);
      if (!clientDoc || clientDoc.userId !== req.authUser!.uid) {
        res.status(403).json({ error: 'Forbidden: clients may only generate their own QR pass.' });
        return;
      }
    }

    const signedPayload = signQrPayload({
      clientId,
      qrCodeToken,
      issuedAt: Date.now(),
    });
    res.json({
      signedPayload,
      fallbackToken: `HIVE-TOKEN:${clientId}:${qrCodeToken}`,
    });
  });

  // Verify scanned QR attendance payload (Admin or Staff with attendance permission only)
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

  // Authoritative server-side HIVE 10% discount calculation
  app.post('/api/payments/calculate', requireFirebaseAuth, requireRole(['admin', 'staff', 'client']), (req: AuthenticatedRequest, res: Response) => {
    const { originalAmount, applyHiveDiscount, discountPercent } = req.body ?? {};
    if (typeof originalAmount !== 'number' || !Number.isFinite(originalAmount) || originalAmount < 0 || originalAmount > 1000000) {
      res.status(400).json({ error: 'Invalid originalAmount.' });
      return;
    }
    const rate = typeof discountPercent === 'number' && Number.isFinite(discountPercent) ? discountPercent : 10;
    const pricing = computeHivePricing(originalAmount, Boolean(applyHiveDiscount), rate);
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

  // Create Razorpay order on server with 10% HIVE discount validated
  app.post('/api/payments/create-order', requireFirebaseAuth, requireRole(['admin', 'staff', 'client'], 'payments'), async (req: AuthenticatedRequest, res: Response) => {
    const keyId = process.env.RAZORPAY_KEY_ID || '';
    const keySecret = process.env.RAZORPAY_KEY_SECRET || '';
    if (!keyId || !keySecret) {
      res.status(503).json({
        error: 'Razorpay gateway is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings -> Secrets to process live online payments, or record Cash / UPI at the front desk.',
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
          res.status(403).json({ error: 'Forbidden: clients may only initiate payments for their own profile.' });
          return;
        }
      }
    }

    const pricing = computeHivePricing(
      originalAmount,
      Boolean(applyHiveDiscount),
      typeof discountPercent === 'number' ? discountPercent : 10,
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
          receipt: typeof receipt === 'string' ? receipt.slice(0, 40) : `HIVE-${Date.now()}`,
          notes: typeof notes === 'object' && notes !== null ? {
            clientId: String(notes.clientId || '').slice(0, 64),
            planId: String(notes.planId || '').slice(0, 64),
            uid: req.authUser?.uid || '',
          } : { uid: req.authUser?.uid || '' },
        }),
      });

      const orderData = await rzpResponse.json();
      if (!rzpResponse.ok) {
        res.status(rzpResponse.status).json({ error: orderData?.error?.description || 'Failed to create Razorpay order.' });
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
      res.status(503).json({ error: 'Razorpay secret is not configured on the server.' });
      return;
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body ?? {};
    if (
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_signature !== 'string'
    ) {
      res.status(400).json({ error: 'Missing Razorpay verification fields.' });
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
    console.log(`HIVE FITNESS server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HIVE FITNESS server:', err);
  process.exit(1);
});
