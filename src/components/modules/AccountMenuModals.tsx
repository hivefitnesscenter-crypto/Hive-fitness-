import { useState } from 'react';
import { sendPasswordResetEmail, updatePassword } from 'firebase/auth';
import { CheckCircle2, KeyRound, Settings, User, X } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { updateClientFields, updateUserSelfFields } from '../../lib/hiveService';
import { type ClientProfile, type UserProfile } from '../../types/hive';
import { type ShellMenuAction } from '../AppShell';
import { TermsAndRulesModal } from './TermsAndRulesModal';

interface AccountMenuModalsProps {
  activeAction: ShellMenuAction | null;
  userProfile: UserProfile;
  clientProfile?: ClientProfile | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function AccountMenuModals({
  activeAction,
  userProfile,
  clientProfile,
  onClose,
  onSaved,
}: AccountMenuModalsProps) {
  const [displayName, setDisplayName] = useState(
    clientProfile?.fullName || userProfile.displayName || '',
  );
  const [mobile, setMobile] = useState(clientProfile?.mobile || userProfile.mobile || '');
  const [address, setAddress] = useState(clientProfile?.address || '');
  const [fitnessGoal, setFitnessGoal] = useState(clientProfile?.fitnessGoal || '');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!activeAction) return null;

  if (
    activeAction === 'terms' ||
    activeAction === 'privacy' ||
    activeAction === 'company_rules' ||
    activeAction === 'membership_rules'
  ) {
    return (
      <TermsAndRulesModal
        readOnlySection={activeAction === 'membership_rules' ? 'membership_policy' : activeAction}
        onAccepted={async () => {}}
        onClose={onClose}
      />
    );
  }

  async function handleSaveAccountSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await updateUserSelfFields(userProfile.uid, {
        displayName: displayName.trim(),
        mobile: mobile.trim(),
      });
      if (clientProfile) {
        await updateClientFields(clientProfile.clientId, {
          fullName: displayName.trim(),
          mobile: mobile.trim(),
          address: address.trim() || clientProfile.address,
          fitnessGoal: fitnessGoal.trim() || clientProfile.fitnessGoal,
        });
      }
      setSuccessMsg('Account settings saved.');
      await onSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save account settings.');
    } finally {
      setBusy(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      if (newPassword.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      if (newPassword !== confirmPassword) {
        throw new Error('Passwords do not match.');
      }
      if (!auth.currentUser) {
        throw new Error('Session expired. Please sign in again.');
      }
      await updatePassword(auth.currentUser, newPassword);
      if (userProfile.passwordResetRequired) {
        await updateUserSelfFields(userProfile.uid, { passwordResetRequired: false });
      }
      setNewPassword('');
      setConfirmPassword('');
      setSuccessMsg('Password updated successfully.');
      await onSaved();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to update password.';
      if (msg.includes('requires-recent-login')) {
        setError(
          'Security check requires recent sign-in. Use "Send Reset Link to Email" below to change your password securely.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendPasswordResetEmail() {
    setBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await sendPasswordResetEmail(auth, userProfile.email);
      setSuccessMsg(`Password reset email sent to ${userProfile.email}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {activeAction === 'profile' && <User className="w-4 h-4 text-[#D4AF37]" />}
            {activeAction === 'account_settings' && <Settings className="w-4 h-4 text-[#D4AF37]" />}
            {activeAction === 'change_password' && <KeyRound className="w-4 h-4 text-[#D4AF37]" />}
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              {activeAction === 'profile'
                ? 'Profile Details'
                : activeAction === 'account_settings'
                  ? 'Account Settings'
                  : 'Change Password'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {activeAction === 'profile' && (
            <div className="space-y-3 text-xs">
              <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 space-y-2.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[#8D95A3]">Name</span>
                  <span className="font-semibold text-[#F4F5F7]">{userProfile.displayName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8D95A3]">Email</span>
                  <span className="font-mono text-[#C0C5CE]">{userProfile.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8D95A3]">Role / Designation</span>
                  <span className="uppercase font-semibold text-[#E6C667]">
                    {userProfile.designation || userProfile.role}
                  </span>
                </div>
                {userProfile.staffIdCode && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8D95A3]">Staff ID</span>
                    <span className="font-mono text-[#E6C667]">{userProfile.staffIdCode}</span>
                  </div>
                )}
                {clientProfile && (
                  <>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#8D95A3]">Client ID</span>
                      <span className="font-mono text-[#E6C667]">{clientProfile.memberCode}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#8D95A3]">Mobile</span>
                      <span className="font-mono text-[#F4F5F7]">{clientProfile.mobile}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#8D95A3]">Starting / Current Weight</span>
                      <span className="font-mono text-[#F4F5F7]">
                        {clientProfile.startingWeightKg || clientProfile.weightKg} kg /{' '}
                        {clientProfile.currentWeightKg || clientProfile.weightKg} kg
                      </span>
                    </div>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full min-h-[42px] rounded-xl bg-[#171921] text-xs font-semibold text-[#F4F5F7] cursor-pointer"
              >
                Close
              </button>
            </div>
          )}

          {activeAction === 'account_settings' && (
            <form onSubmit={handleSaveAccountSettings} className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Full Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Mobile Number</span>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
              {clientProfile && (
                <>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Address</span>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Fitness Goal</span>
                    <input
                      type="text"
                      value={fitnessGoal}
                      onChange={(e) => setFitnessGoal(e.target.value)}
                      className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                </>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Account Settings'}
              </button>
            </form>
          )}

          {activeAction === 'change_password' && (
            <div className="space-y-4">
              <form onSubmit={handleChangePassword} className="space-y-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">New Password *</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Confirm New Password *</span>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Updating...' : 'Update Password'}
                </button>
              </form>

              <div className="pt-3 border-t border-[#1E2028] text-center">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSendPasswordResetEmail}
                  className="text-xs font-medium text-[#E6C667] hover:underline cursor-pointer"
                >
                  Or Send Password Reset Link to {userProfile.email}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
