import {
  type CheckInMethod,
  type EntryValidationOutcome,
  type UserRole,
} from '../types/hive';
import { auth } from './firebase';

async function authHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function apiVerifyUserRole(selectedRole: UserRole): Promise<{
  authorized: boolean;
  role: UserRole;
  permissions: string[];
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/auth/verify-role', {
    method: 'POST',
    headers,
    body: JSON.stringify({ selectedRole }),
  });
  const data = await res.json();
  if (!res.ok || !data.authorized) {
    throw new Error(data.error || 'Role verification denied by server.');
  }
  return data as {
    authorized: boolean;
    role: UserRole;
    permissions: string[];
  };
}

export async function apiCaptureAgreementContext(): Promise<{
  dateKey: string;
  acceptanceDateIST: string;
  acceptanceTimeIST: string;
  timeZone: string;
  serverTimestampUtc: string;
  ipAddress: string;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/agreements/capture-context', {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to capture agreement timestamp.');
  return data;
}

export async function apiSignQr(clientId: string, qrCodeToken: string) {
  const headers = await authHeaders();
  const res = await fetch('/api/qr/sign', {
    method: 'POST',
    headers,
    body: JSON.stringify({ clientId, qrCodeToken }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to sign QR code.');
  return data as { signedPayload: string; fallbackToken: string };
}

export async function apiVerifyQr(qrPayload: string) {
  const headers = await authHeaders();
  const res = await fetch('/api/qr/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ qrPayload }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'QR verification failed.');
  return data as {
    valid: boolean;
    format: 'signed' | 'token';
    clientId: string;
    qrCodeToken: string;
    issuedAt: number | null;
  };
}

export async function apiSendCheckInOtp(clientId: string) {
  const headers = await authHeaders();
  const res = await fetch('/api/otp/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ clientId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to send OTP.');
  return data as {
    sent: boolean;
    maskedMobile: string;
    expiresAt: number;
    expiryMinutes: number;
    maxAttempts: number;
    deliveryMode: 'sms_gateway' | 'reception_dispatch';
    previewOtp?: string;
  };
}

export async function apiVerifyCheckInOtp(clientId: string, otp: string) {
  const headers = await authHeaders();
  const res = await fetch('/api/otp/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ clientId, otp }),
  });
  const data = await res.json();
  if (!res.ok || !data.verified) {
    throw new Error(data.error || 'OTP verification failed.');
  }
  return data as { verified: boolean; clientId: string; verifiedAt: number };
}

export async function apiValidateGymEntry(payload: {
  clientId: string;
  method: CheckInMethod;
  qrPayload?: string;
  cardId?: string;
  reason?: string;
}) {
  const headers = await authHeaders();
  const res = await fetch('/api/checkin/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok && res.status >= 500) {
    throw new Error(data.error || 'Entry validation service error.');
  }
  return data as {
    allowed: boolean;
    outcome: EntryValidationOutcome;
    message: string;
    dateKey: string;
    acceptanceDateIST: string;
    acceptanceTimeIST: string;
  };
}

export async function apiCalculatePricing(
  originalAmount: number,
  applyHiveDiscount: boolean,
  discountPercent = 0,
) {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/calculate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ originalAmount, applyHiveDiscount, discountPercent }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to compute pricing.');
  return data as {
    originalAmount: number;
    discountPercent: number;
    discountAmount: number;
    finalAmount: number;
  };
}

export async function apiGetRazorpayStatus() {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/razorpay-status', { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to check gateway status.');
  return data as { configured: boolean; keyId: string | null };
}

export async function apiCreateRazorpayOrder(payload: {
  originalAmount: number;
  applyHiveDiscount: boolean;
  discountPercent: number;
  currency: string;
  receipt: string;
  notes?: Record<string, string>;
}) {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to create Razorpay order.');
  return data as {
    orderId: string;
    amount: number;
    currency: string;
    keyId: string;
    pricing: {
      originalAmount: number;
      discountPercent: number;
      discountAmount: number;
      finalAmount: number;
    };
  };
}

export async function apiVerifyRazorpayPayment(payload: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}) {
  const headers = await authHeaders();
  const res = await fetch('/api/payments/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Payment verification failed.');
  return data as {
    verified: boolean;
    razorpayOrderId: string;
    razorpayPaymentId: string;
  };
}
