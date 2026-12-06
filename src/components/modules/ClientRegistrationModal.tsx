import { useState } from 'react';
import { Upload, X } from 'lucide-react';
import {
  calculateBmi,
  generateQrSecretToken,
  makeId,
  saveClientAndMedical,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  type ClientProfile,
  type MedicalRecord,
  type TrainerProfile,
  type UserRole,
} from '../../types/hive';

interface ClientRegistrationModalProps {
  currentUserId: string;
  currentUserRole: UserRole;
  existingClient?: ClientProfile | null;
  existingMedical?: MedicalRecord | null;
  trainers: TrainerProfile[];
  prefillSelf?: { uid: string; email: string; displayName: string } | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function ClientRegistrationModal({
  currentUserId,
  currentUserRole,
  existingClient,
  existingMedical,
  trainers,
  prefillSelf,
  onClose,
  onSaved,
}: ClientRegistrationModalProps) {
  const isNew = !existingClient;
  const canEditMedical =
    isNew ||
    currentUserRole === 'admin' ||
    currentUserRole === 'client';

  const [fullName, setFullName] = useState(existingClient?.fullName || prefillSelf?.displayName || '');
  const [dateOfBirth, setDateOfBirth] = useState(existingClient?.dateOfBirth || '1996-01-01');
  const [gender, setGender] = useState<ClientProfile['gender']>(
    existingClient?.gender || 'prefer_not_to_say',
  );
  const [mobile, setMobile] = useState(existingClient?.mobile || '');
  const [email, setEmail] = useState(existingClient?.email || prefillSelf?.email || '');
  const [address, setAddress] = useState(existingClient?.address || '');
  const [emergencyContactName, setEmergencyContactName] = useState(existingClient?.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(existingClient?.emergencyContactPhone || '');

  const [isMinor, setIsMinor] = useState(existingClient?.isMinor || false);
  const [guardianName, setGuardianName] = useState(existingClient?.guardianName || '');
  const [guardianPhone, setGuardianPhone] = useState(existingClient?.guardianPhone || '');
  const [guardianRelation, setGuardianRelation] = useState(existingClient?.guardianRelation || '');
  const [photoUrl, setPhotoUrl] = useState(existingClient?.photoUrl || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [heightCm, setHeightCm] = useState(String(existingClient?.heightCm || 172));
  const [weightKg, setWeightKg] = useState(String(existingClient?.weightKg || 72));
  const [fitnessGoal, setFitnessGoal] = useState(existingClient?.fitnessGoal || 'Strength & Conditioning');
  const [healthDeclarationSummary, setHealthDeclarationSummary] = useState(
    existingClient?.healthDeclarationSummary || 'No known cardiovascular or chronic medical restrictions.',
  );
  const [assignedTrainerId, setAssignedTrainerId] = useState(existingClient?.assignedTrainerId || '');

  const [medicalHistory, setMedicalHistory] = useState(existingMedical?.medicalHistory || 'None');
  const [cardiovascularConditions, setCardiovascularConditions] = useState(existingMedical?.cardiovascularConditions || 'None');
  const [bloodPressure, setBloodPressure] = useState(existingMedical?.bloodPressure || 'Normal');
  const [diabetes, setDiabetes] = useState(existingMedical?.diabetes || 'No');
  const [asthma, setAsthma] = useState(existingMedical?.asthma || 'No');
  const [thyroidConditions, setThyroidConditions] = useState(existingMedical?.thyroidConditions || 'No');
  const [pcos, setPcos] = useState(existingMedical?.pcos || 'N/A');
  const [previousInjuries, setPreviousInjuries] = useState(existingMedical?.previousInjuries || 'None');
  const [allergies, setAllergies] = useState(existingMedical?.allergies || 'None');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bmiPreview = calculateBmi(Number(weightKg) || 0, Number(heightCm) || 0);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadMediaFile('member_photos', file);
      setPhotoUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload member photo.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      const clientId = existingClient?.clientId || makeId('cli');
      const linkedUid = existingClient?.userId || prefillSelf?.uid || '';
      const selectedTrainer = trainers.find((t) => t.trainerId === assignedTrainerId);
      const qrCodeToken = existingClient?.qrCodeToken || generateQrSecretToken();

      const clientPayload: Omit<ClientProfile, 'createdAt' | 'updatedAt'> = {
        clientId,
        memberCode: existingClient?.memberCode || '',
        userId: linkedUid,
        fullName,
        dateOfBirth,
        gender,
        mobile,
        email: email.trim().toLowerCase(),
        address,
        emergencyContactName,
        emergencyContactPhone,
        isMinor,
        guardianName: isMinor ? guardianName : '',
        guardianPhone: isMinor ? guardianPhone : '',
        guardianRelation: isMinor ? guardianRelation : '',
        photoUrl,
        heightCm: Number(heightCm) || 170,
        weightKg: Number(weightKg) || 70,
        fitnessGoal,
        healthDeclarationSummary,
        assignedTrainerId: selectedTrainer?.trainerId || existingClient?.assignedTrainerId || '',
        assignedTrainerEmail: selectedTrainer?.email || existingClient?.assignedTrainerEmail || '',
        assignedTrainerName: selectedTrainer?.fullName || existingClient?.assignedTrainerName || '',
        qrCodeToken,
        qrActive: Boolean(existingClient?.qrActive),
        mobileVerificationActive: Boolean(existingClient?.mobileVerificationActive),
        agreementAccepted: Boolean(existingClient?.agreementAccepted),
        acceptedAgreementId: existingClient?.acceptedAgreementId || '',
        acceptedAgreementVersion: existingClient?.acceptedAgreementVersion || '',
        agreementAcceptedAt: existingClient?.agreementAcceptedAt || '',
        entryAccessActive: Boolean(existingClient?.entryAccessActive),
        currentPlanName: existingClient?.currentPlanName || '',
        membershipStartDate: existingClient?.membershipStartDate || '',
        membershipExpiryDate: existingClient?.membershipExpiryDate || '',
        paymentStatus: existingClient?.paymentStatus || 'unpaid',
        membershipStatus: existingClient?.membershipStatus || 'pending',
      };

      const medicalPayload: Omit<MedicalRecord, 'createdAt' | 'updatedAt'> = {
        clientId,
        userId: linkedUid,
        assignedTrainerEmail: clientPayload.assignedTrainerEmail,
        medicalHistory,
        cardiovascularConditions,
        bloodPressure,
        diabetes,
        asthma,
        thyroidConditions,
        pcos,
        previousInjuries,
        allergies,
        updatedBy: currentUserId,
      };

      await saveClientAndMedical({
        client: clientPayload,
        medical: medicalPayload,
        isNew,
        actorRole: currentUserRole,
      });

      await onSaved();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save member profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl bg-[#0F1014] border border-[#272932] rounded-t-3xl sm:rounded-2xl max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
              {isNew ? 'Register New Member' : `Update Member Profile · ${existingClient?.fullName}`}
            </h3>
            <p className="text-xs text-[#8D95A3]">
              Personal, emergency contact, ID photo, and health declaration records
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] hover:text-[#F4F5F7] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {/* Personal Details */}
          <div className="space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
              Personal &amp; Contact Information
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Full Name *</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Date of Birth *</span>
                <input
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Gender (Optional)</span>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as ClientProfile['gender'])}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="prefer_not_to_say">Prefer not to say</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Mobile Number *</span>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Email Address (Optional)</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Address *</span>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Emergency Contact Name *</span>
                <input
                  type="text"
                  required
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Emergency Contact Number *</span>
                <input
                  type="tel"
                  required
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>
            </div>
          </div>

          {/* Photo & Minor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#1E2028]">
            <div className="space-y-1.5">
              <span className="text-xs text-[#C0C5CE]">Member Photo (ID Card)</span>
              <div className="flex items-center gap-3">
                {photoUrl && (
                  <img
                    src={photoUrl}
                    alt="Member"
                    className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40"
                  />
                )}
                <label className="min-h-[40px] px-3 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-medium text-[#C0C5CE] inline-flex items-center gap-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                  <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                </label>
              </div>
            </div>

            <div className="flex items-center">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMinor}
                  onChange={(e) => setIsMinor(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span className="text-xs font-medium text-[#F4F5F7]">
                  Minor Registration (Under 18 — Guardian required)
                </span>
              </label>
            </div>
          </div>

          {isMinor && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#090A0D] border border-[#22242D] rounded-xl p-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Guardian Full Name *</span>
                <input
                  type="text"
                  required={isMinor}
                  value={guardianName}
                  onChange={(e) => setGuardianName(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Guardian Phone *</span>
                <input
                  type="tel"
                  required={isMinor}
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Relationship *</span>
                <input
                  type="text"
                  required={isMinor}
                  value={guardianRelation}
                  onChange={(e) => setGuardianRelation(e.target.value)}
                  placeholder="Parent / Legal Guardian"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
            </div>
          )}

          {/* Physical Metrics & Trainer */}
          <div className="space-y-4 pt-2 border-t border-[#1E2028]">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Fitness Baseline &amp; Coach Assignment
              </h4>
              <span className="font-mono tabular-nums text-xs text-[#E6C667]">
                Calculated BMI: {bmiPreview}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Height (cm) *</span>
                <input
                  type="number"
                  required
                  min={50}
                  max={280}
                  step="0.5"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Weight (kg) *</span>
                <input
                  type="number"
                  required
                  min={15}
                  max={350}
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Primary Fitness Goal *</span>
                <input
                  type="text"
                  required
                  value={fitnessGoal}
                  onChange={(e) => setFitnessGoal(e.target.value)}
                  placeholder="Fat loss, Hypertrophy, Athletic conditioning"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>

              {(currentUserRole === 'admin' || currentUserRole === 'staff') && (
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Assigned Trainer</span>
                  <select
                    value={assignedTrainerId}
                    onChange={(e) => setAssignedTrainerId(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  >
                    <option value="">Unassigned</option>
                    {trainers.map((t) => (
                      <option key={t.trainerId} value={t.trainerId}>
                        {t.fullName} ({t.specialization})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Relevant Health Declaration Summary *</span>
              <input
                type="text"
                required
                value={healthDeclarationSummary}
                onChange={(e) => setHealthDeclarationSummary(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* Medical Screening */}
          {canEditMedical && (
            <div className="space-y-4 pt-2 border-t border-[#1E2028]">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                Restricted Medical Screening
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Cardiovascular Conditions</span>
                  <input
                    type="text"
                    value={cardiovascularConditions}
                    onChange={(e) => setCardiovascularConditions(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Blood Pressure</span>
                  <input
                    type="text"
                    value={bloodPressure}
                    onChange={(e) => setBloodPressure(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Diabetes</span>
                  <input
                    type="text"
                    value={diabetes}
                    onChange={(e) => setDiabetes(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Asthma</span>
                  <input
                    type="text"
                    value={asthma}
                    onChange={(e) => setAsthma(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Thyroid Conditions</span>
                  <input
                    type="text"
                    value={thyroidConditions}
                    onChange={(e) => setThyroidConditions(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">PCOS</span>
                  <input
                    type="text"
                    value={pcos}
                    onChange={(e) => setPcos(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Previous Injuries</span>
                  <input
                    type="text"
                    value={previousInjuries}
                    onChange={(e) => setPreviousInjuries(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Allergies</span>
                  <input
                    type="text"
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Additional Medical History Notes</span>
                <textarea
                  rows={2}
                  value={medicalHistory}
                  onChange={(e) => setMedicalHistory(e.target.value)}
                  className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
            </div>
          )}

          <div className="pt-3 border-t border-[#1E2028] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] text-sm font-medium text-[#C0C5CE] hover:text-[#F4F5F7] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : isNew ? 'Save Member Profile' : 'Update Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
