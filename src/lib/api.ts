import {
  type CheckInMethod,
  type EntryValidationOutcome,
  type LoginPortalChoice,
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

export async function apiVerifyUserRole(selectedPortal: LoginPortalChoice): Promise<{
  authorized: boolean;
  role: UserRole;
  permissions: string[];
  designation?: string;
  staffIdCode?: string;
  canViewMedicalHistory?: boolean;
  passwordResetRequired?: boolean;
}> {
  const headers = await authHeaders();
  const res = await fetch('/api/auth/verify-role', {
    method: 'POST',
    headers,
    body: JSON.stringify({ selectedPortal }),
  });
  const data = await res.json();
  if (!res.ok || !data.authorized) {
    throw new Error(data.error || 'Role verification denied by server.');
  }
  return data;
}

export async function apiSendRegistrationOtp(mobile: string, fullName?: string) {
  const res = await fetch('/api/otp/registration/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile, fullName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to send registration OTP.');
  return data as {
    sent: boolean;
    maskedMobile: string;
    expiresAt: number;
    expiryMinutes: number;
    deliveryMode: 'sms_gateway' | 'verification_dispatch';
    previewOtp?: string;
  };
}

export async function apiVerifyRegistrationOtp(mobile: string, otp: string) {
  const res = await fetch('/api/otp/registration/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mobile, otp }),
  });
  const data = await res.json();
  if (!res.ok || !data.verified) {
    throw new Error(data.error || 'Mobile OTP verification failed.');
  }
  return data as {
    verified: boolean;
    mobile: string;
    verifiedAt: number;
    verificationToken: string;
  };
}

export async function apiValidateClientGpsCheckIn(payload: {
  clientId: string;
  lat: number;
  lng: number;
  accuracyMeters?: number;
}) {
  const headers = await authHeaders();
  const res = await fetch('/api/attendance/client/checkin', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.allowed) {
    throw new Error(data.error || 'GPS check-in rejected.');
  }
  return data as {
    allowed: boolean;
    distanceMeters: number;
    allowedRadiusMeters: number;
    dateKey: string;
    checkInTime: string;
    serverTimestampUtc: string;
  };
}

export async function apiValidateClientGpsCheckOut(payload: {
  clientId: string;
  lat: number;
  lng: number;
}) {
  const headers = await authHeaders();
  const res = await fetch('/api/attendance/client/checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok || !data.allowed) {
    throw new Error(data.error || 'GPS check-out rejected.');
  }
  return data as {
    allowed: boolean;
    distanceMeters: number;
    allowedRadiusMeters: number;
    dateKey: string;
    checkOutTime: string;
    serverTimestampUtc: string;
  };
}

export async function apiGetStaffAttendanceServerContext() {
  const headers = await authHeaders();
  const res = await fetch('/api/attendance/staff/context', {
    method: 'POST',
    headers,
    body: JSON.stringify({}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Unable to verify server shift timestamp.');
  return data as {
    dateKey: string;
    timeIST: string;
    serverTimestampUtc: string;
    epochMs: number;
  };
}

export async function apiValidateWeightWindowContext(slot: 'check_in' | 'check_out') {
  const headers = await authHeaders();
  const res = await fetch('/api/weights/validate-context', {
    method: 'POST',
    headers,
    body: JSON.stringify({ slot }),
  });
  const data = await res.json();
  if (!res.ok || !data.allowed) {
    throw new Error(data.error || 'Daily weight entry window validation failed.');
  }
  return data as {
    allowed: boolean;
    dateKey: string;
    timeIST: string;
    serverTimestampUtc: string;
    hourIST: number;
    windowStartHour: number;
    windowEndHour: number;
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
