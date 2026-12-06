import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ClipboardList,
  Clock,
  Dumbbell,
  HeartPulse,
  TrendingUp,
  Users,
  Video,
} from 'lucide-react';
import {
  calculateBmi,
  checkOutTrainerAttendance,
  createTrainerAttendance,
  fetchAppSettings,
  fetchClients,
  fetchFitnessProgress,
  fetchMedicalRecord,
  fetchTrainerAttendance,
  fetchWorkoutPlans,
  fetchWorkoutVideos,
  makeId,
  nowTimeIST,
  saveFitnessProgress,
  saveWorkoutPlan,
  saveWorkoutVideo,
  todayDateKey,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  type AppSettings,
  type ClientProfile,
  type FitnessProgress,
  type MedicalRecord,
  type NotificationItem,
  type TrainerAttendanceRecord,
  type UserProfile,
  type WorkoutPlan,
  type WorkoutVideo,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import { WORKOUT_STRENGTH_URL } from '../SplashScreen';

interface TrainerDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const TRAINER_TABS: NavTab[] = [
  { id: 'members', label: 'Assigned Members', icon: Users },
  { id: 'workouts', label: 'Workout Plans', icon: ClipboardList },
  { id: 'progress', label: 'Client Progress', icon: TrendingUp },
  { id: 'shifts', label: 'Trainer Shift', icon: Clock },
];

export function TrainerDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onSignOut,
}: TrainerDashboardProps) {
  const [activeTab, setActiveTab] = useState('members');
  const [settings, setSettings] = useState<AppSettings>({
    settingId: 'global',
    gymName: 'HIGH FITNESS',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    otpExpiryMinutes: 5,
    otpMaxAttempts: 3,
    activeAgreementVersion: 'HF-MA-V1.0',
    allowClientSelfRegistration: true,
    updatedBy: 'system',
  });
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [selectedClient, setSelectedClient] = useState<ClientProfile | null>(null);
  const [selectedMedical, setSelectedMedical] = useState<MedicalRecord | null>(null);
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlan[]>([]);
  const [workoutVideos, setWorkoutVideos] = useState<WorkoutVideo[]>([]);
  const [progressLogs, setProgressLogs] = useState<FitnessProgress[]>([]);
  const [shifts, setShifts] = useState<TrainerAttendanceRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Forms
  const [wpClientId, setWpClientId] = useState('');
  const [wpTitle, setWpTitle] = useState('');
  const [wpGoal, setWpGoal] = useState('');
  const [wpDays, setWpDays] = useState('Mon / Wed / Fri');
  const [wpExercises, setWpExercises] = useState('');

  const [vidTitle, setVidTitle] = useState('');
  const [vidCategory, setVidCategory] = useState('Strength');
  const [vidDifficulty, setVidDifficulty] = useState<WorkoutVideo['difficulty']>('intermediate');
  const [vidDuration, setVidDuration] = useState('20');
  const [vidUrl, setVidUrl] = useState('');
  const [vidFile, setVidFile] = useState<File | null>(null);
  const [vidTarget, setVidTarget] = useState('all');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const [progClientId, setProgClientId] = useState('');
  const [progWeight, setProgWeight] = useState('');
  const [progNotes, setProgNotes] = useState('');

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [sData, cData, wpData, vidData, pData, tAtt] = await Promise.all([
        fetchAppSettings(),
        fetchClients({ role: 'trainer', uid: userProfile.uid, email: userProfile.email }),
        fetchWorkoutPlans({ role: 'trainer', uid: userProfile.uid, email: userProfile.email }),
        fetchWorkoutVideos('trainer', userProfile.uid),
        fetchFitnessProgress({ role: 'trainer', uid: userProfile.uid, email: userProfile.email }),
        fetchTrainerAttendance('trainer', userProfile.uid),
      ]);
      setSettings(sData);
      setClients(cData);
      setWorkoutPlans(wpData);
      setWorkoutVideos(vidData);
      setProgressLogs(pData);
      setShifts(tAtt);
      if (cData[0] && !wpClientId) setWpClientId(cData[0].clientId);
      if (cData[0] && !progClientId) {
        setProgClientId(cData[0].clientId);
        setProgWeight(String(cData[0].weightKg));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load trainer workspace.');
    }
  }, [progClientId, userProfile.email, userProfile.uid, wpClientId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleInspectMember(c: ClientProfile) {
    setSelectedClient(c);
    const med = await fetchMedicalRecord(c.clientId).catch(() => null);
    setSelectedMedical(med);
  }

  const today = todayDateKey();
  const activeShift = shifts.find((s) => s.dateKey === today && s.status === 'checked_in');

  async function handleTrainerCheckIn() {
    await createTrainerAttendance({
      recordId: makeId('tatt'),
      trainerId: userProfile.uid,
      userId: userProfile.uid,
      trainerName: userProfile.displayName,
      dateKey: today,
      checkInTime: nowTimeIST(),
      hoursWorked: 0,
      status: 'checked_in',
    });
    await loadData();
  }

  async function handleTrainerCheckOut() {
    if (!activeShift) return;
    await checkOutTrainerAttendance(activeShift.recordId, nowTimeIST(), 8);
    await loadData();
  }

  return (
    <AppShell
      userProfile={userProfile}
      tabs={TRAINER_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName}
    >
      {error && (
        <div className="mb-4 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* ASSIGNED MEMBERS */}
      {activeTab === 'members' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Assigned Members</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#F4F5F7] mt-1">
                {clients.length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Active Workout Plans</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#E6C667] mt-1">
                {workoutPlans.filter((w) => w.status === 'active').length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4 col-span-2 lg:col-span-1">
              <div className="text-xs text-[#8D95A3]">Restricted Boundary</div>
              <div className="text-xs font-medium text-[#86EFAC] mt-2">
                Fitness &amp; Health Scope Only (No Financial Access)
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                My Assigned Members
              </h3>
              {clients.length === 0 ? (
                <p className="text-xs text-[#8D95A3] py-6">
                  No members are assigned to {userProfile.email} yet.
                </p>
              ) : (
                <div className="divide-y divide-[#1E2028] text-xs">
                  {clients.map((c) => (
                    <div key={c.clientId} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-[#F4F5F7]">{c.fullName}</div>
                        <div className="text-[#8D95A3]">
                          Goal: {c.fitnessGoal} · {c.weightKg} kg / {c.heightCm} cm
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleInspectMember(c)}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                      >
                        Health &amp; Goal
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#D4AF37]" />
                <span>Relevant Health Declaration</span>
              </h3>
              {!selectedClient ? (
                <p className="text-xs text-[#8D95A3]">
                  Select an assigned member to review their disclosed health &amp; injury precautions.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="font-semibold text-sm text-[#E6C667]">{selectedClient.fullName}</div>
                  <div className="text-[#C0C5CE]">
                    <strong>Summary:</strong> {selectedClient.healthDeclarationSummary || 'None reported'}
                  </div>
                  {selectedMedical && (
                    <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3 space-y-1.5 text-[#C0C5CE]">
                      <div>Cardiovascular: {selectedMedical.cardiovascularConditions}</div>
                      <div>Blood Pressure: {selectedMedical.bloodPressure}</div>
                      <div>Diabetes: {selectedMedical.diabetes} · Asthma: {selectedMedical.asthma}</div>
                      <div>Previous Injuries: {selectedMedical.previousInjuries}</div>
                      <div>Allergies: {selectedMedical.allergies}</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WORKOUT PLANS & VIDEOS */}
      {activeTab === 'workouts' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const target = clients.find((c) => c.clientId === wpClientId);
                if (!target) return;
                await saveWorkoutPlan({
                  planId: makeId('wp'),
                  clientId: target.clientId,
                  clientUserId: target.userId || '',
                  clientName: target.fullName,
                  trainerId: userProfile.uid,
                  trainerEmail: userProfile.email,
                  trainerName: userProfile.displayName,
                  title: wpTitle,
                  goal: wpGoal,
                  scheduleDays: wpDays,
                  exercisesText: wpExercises,
                  status: 'active',
                });
                setWpTitle('');
                setWpGoal('');
                setWpExercises('');
                await loadData();
              }}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-[#D4AF37]" />
                <span>Create Member Workout Plan</span>
              </h3>
              <select
                required
                value={wpClientId}
                onChange={(e) => setWpClientId(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                {clients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.fullName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={wpTitle}
                onChange={(e) => setWpTitle(e.target.value)}
                placeholder="Plan Title (e.g., 4-Day Hypertrophy Split)"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={wpGoal}
                  onChange={(e) => setWpGoal(e.target.value)}
                  placeholder="Target Goal"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={wpDays}
                  onChange={(e) => setWpDays(e.target.value)}
                  placeholder="Schedule Days"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </div>
              <textarea
                rows={4}
                required
                value={wpExercises}
                onChange={(e) => setWpExercises(e.target.value)}
                placeholder="Exercises, sets, reps, rest..."
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <button
                type="submit"
                disabled={clients.length === 0}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs disabled:opacity-50 cursor-pointer"
              >
                Assign Workout Plan
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setUploadingVideo(true);
                try {
                  let finalUrl = vidUrl.trim();
                  if (vidFile) {
                    finalUrl = await uploadMediaFile('workout_videos', vidFile);
                  }
                  if (!finalUrl) return;
                  await saveWorkoutVideo({
                    videoId: makeId('vid'),
                    title: vidTitle,
                    category: vidCategory,
                    difficulty: vidDifficulty,
                    durationMinutes: Number(vidDuration) || 20,
                    videoUrl: finalUrl,
                    thumbnailUrl: WORKOUT_STRENGTH_URL,
                    trainerId: userProfile.uid,
                    trainerName: userProfile.displayName,
                    targetClientId: vidTarget,
                  });
                  setVidTitle('');
                  setVidUrl('');
                  setVidFile(null);
                  await loadData();
                } finally {
                  setUploadingVideo(false);
                }
              }}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Video className="w-4 h-4 text-[#D4AF37]" />
                <span>Upload Workout Video</span>
              </h3>
              <input
                type="text"
                required
                value={vidTitle}
                onChange={(e) => setVidTitle(e.target.value)}
                placeholder="Video Title"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={vidCategory}
                  onChange={(e) => setVidCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
                <select
                  value={vidDifficulty}
                  onChange={(e) => setVidDifficulty(e.target.value as WorkoutVideo['difficulty'])}
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-2 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={vidDuration}
                  onChange={(e) => setVidDuration(e.target.value)}
                  placeholder="Min"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </div>
              <input
                type="url"
                value={vidUrl}
                onChange={(e) => setVidUrl(e.target.value)}
                placeholder="Video URL (or upload file below)"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => setVidFile(e.target.files?.[0] || null)}
                  className="text-xs text-[#C0C5CE]"
                />
                <select
                  value={vidTarget}
                  onChange={(e) => setVidTarget(e.target.value)}
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-xs text-[#F4F5F7]"
                >
                  <option value="all">All Assigned Members</option>
                  {clients.map((c) => (
                    <option key={c.clientId} value={c.userId || c.clientId}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={uploadingVideo}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                {uploadingVideo ? 'Uploading Video...' : 'Publish Workout Video'}
              </button>
            </form>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h4 className="font-display text-sm font-semibold text-[#F4F5F7]">
              Assigned Plans ({workoutPlans.length}) · Videos ({workoutVideos.length})
            </h4>
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              {workoutPlans.map((w) => (
                <div key={w.planId} className="p-3.5 rounded-xl bg-[#090A0D] border border-[#1E2028] space-y-1">
                  <div className="font-semibold text-[#E6C667]">{w.title}</div>
                  <div className="text-[#8D95A3]">
                    Member: {w.clientName} · {w.scheduleDays}
                  </div>
                  <div className="text-[#C0C5CE] whitespace-pre-wrap">{w.exercisesText}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CLIENT PROGRESS */}
      {activeTab === 'progress' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const target = clients.find((c) => c.clientId === progClientId);
              if (!target) return;
              const w = Number(progWeight) || target.weightKg;
              await saveFitnessProgress({
                progressId: makeId('prg'),
                clientId: target.clientId,
                userId: target.userId || '',
                assignedTrainerEmail: userProfile.email,
                dateKey: today,
                weightKg: w,
                heightCm: target.heightCm,
                bmi: calculateBmi(w, target.heightCm),
                workoutCompleted: true,
                notes: progNotes,
                loggedBy: userProfile.uid,
              });
              setProgNotes('');
              await loadData();
            }}
            className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
          >
            <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#D4AF37]" />
              <span>Log Member Progress</span>
            </h3>
            <select
              required
              value={progClientId}
              onChange={(e) => setProgClientId(e.target.value)}
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            >
              {clients.map((c) => (
                <option key={c.clientId} value={c.clientId}>
                  {c.fullName}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.1"
              required
              value={progWeight}
              onChange={(e) => setProgWeight(e.target.value)}
              placeholder="Updated Weight (kg)"
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
            />
            <input
              type="text"
              value={progNotes}
              onChange={(e) => setProgNotes(e.target.value)}
              placeholder="Session observations & strength PRs"
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <button
              type="submit"
              disabled={clients.length === 0}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
            >
              Save Progress Entry
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Recent Member Progress Logs ({progressLogs.length})
            </h3>
            <div className="divide-y divide-[#1E2028] text-xs">
              {progressLogs.map((p) => (
                <div key={p.progressId} className="py-2.5 flex justify-between gap-3">
                  <div>
                    <div className="font-mono text-[#E6C667]">{p.dateKey}</div>
                    <div className="text-[#C0C5CE]">{p.notes || 'Workout completed'}</div>
                  </div>
                  <div className="font-mono tabular-nums text-[#F4F5F7] text-right">
                    {p.weightKg} kg · BMI {p.bmi}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TRAINER SHIFT */}
      {activeTab === 'shifts' && (
        <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4 max-w-2xl">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Trainer Shift Check-In &amp; Check-Out (IST)
            </h3>
            {!activeShift ? (
              <button
                type="button"
                onClick={handleTrainerCheckIn}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Check In Shift
              </button>
            ) : (
              <button
                type="button"
                onClick={handleTrainerCheckOut}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] text-xs font-semibold cursor-pointer"
              >
                Check Out ({activeShift.checkInTime})
              </button>
            )}
          </div>
          <div className="divide-y divide-[#1E2028] text-xs">
            {shifts.map((s) => (
              <div key={s.recordId} className="py-2.5 flex justify-between">
                <span className="font-mono text-[#C0C5CE]">
                  {s.dateKey} · {s.checkInTime} - {s.checkOutTime || 'Active'}
                </span>
                <span className="uppercase font-semibold text-[#E6C667]">{s.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
