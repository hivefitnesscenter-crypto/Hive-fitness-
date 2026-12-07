import { useState } from 'react';
import { Check, HeartPulse, ShieldCheck, X } from 'lucide-react';
import { saveClientMedicalQuestionnaire } from '../../lib/hiveService';
import {
  type ClientProfile,
  MEDICAL_QUESTIONS,
  type MedicalQuestionAnswer,
  type MedicalRecord,
} from '../../types/hive';

interface MedicalQuestionnaireModalProps {
  client: ClientProfile;
  existingMedical?: MedicalRecord | null;
  actorUid: string;
  canClose?: boolean;
  onClose?: () => void;
  onSaved: () => Promise<void>;
}

export function MedicalQuestionnaireModal({
  client,
  existingMedical,
  actorUid,
  canClose = false,
  onClose,
  onSaved,
}: MedicalQuestionnaireModalProps) {
  const [answers, setAnswers] = useState<(MedicalQuestionAnswer | '')[]>(() =>
    MEDICAL_QUESTIONS.map((_, idx) => existingMedical?.questionnaireAnswers?.[idx] || ''),
  );
  const [details, setDetails] = useState<string[]>(() =>
    MEDICAL_QUESTIONS.map((_, idx) => existingMedical?.questionnaireDetails?.[idx] || ''),
  );
  const [heightCm, setHeightCm] = useState<string>(
    String(existingMedical?.heightCm || client.heightCm || 170),
  );
  const [startingWeightKg, setStartingWeightKg] = useState<string>(
    String(existingMedical?.startingWeightKg || client.startingWeightKg || client.weightKg || 70),
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allAnswered = answers.every(
    (ans) => ans === 'yes' || ans === 'no' || ans === 'not_applicable',
  );

  function setAnswerAt(idx: number, val: MedicalQuestionAnswer) {
    setAnswers((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  }

  function setDetailAt(idx: number, val: string) {
    setDetails((prev) => {
      const next = [...prev];
      next[idx] = val;
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!allAnswered) {
      setError('Please answer all 10 medical questions before proceeding.');
      return;
    }
    for (let i = 0; i < MEDICAL_QUESTIONS.length; i++) {
      if (answers[i] === 'yes' && MEDICAL_QUESTIONS[i].requiresDetailsOnYes && !details[i].trim()) {
        setError(`Please enter details for Question ${i + 1} since you selected Yes.`);
        return;
      }
    }
    const h = Number(heightCm);
    const w = Number(startingWeightKg);
    if (!Number.isFinite(h) || h < 50 || h > 280) {
      setError('Please enter a valid Height in cm (50 - 280).');
      return;
    }
    if (!Number.isFinite(w) || w < 15 || w > 350) {
      setError('Please enter a valid Starting Weight in kg (15 - 350).');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await saveClientMedicalQuestionnaire({
        client,
        answers: answers as MedicalQuestionAnswer[],
        details,
        heightCm: h,
        startingWeightKg: w,
        actorUid,
      });
      await onSaved();
      if (onClose) onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save medical questionnaire.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl bg-[#0F1014] border border-[#272932] rounded-t-3xl sm:rounded-2xl max-h-[94vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#171921] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
              <HeartPulse className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
                HiveFitness Medical Safety Questionnaire
              </h3>
              <p className="text-xs text-[#8D95A3]">
                10 required safety screening questions + baseline measurements · Protected &amp; confidential
              </p>
            </div>
          </div>
          {canClose && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {/* Baseline Height & Starting Weight */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#090A0D] border border-[#D4AF37]/30 rounded-2xl p-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#E6C667]">Height (cm) *</span>
              <input
                type="number"
                required
                min={50}
                max={280}
                step="0.5"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#E6C667]">Starting Weight (kg) *</span>
              <input
                type="number"
                required
                min={15}
                max={350}
                step="0.1"
                value={startingWeightKg}
                onChange={(e) => setStartingWeightKg(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* 10 Questions with Real Clickable Highlighted Boxes */}
          <div className="space-y-3">
            {MEDICAL_QUESTIONS.map((q, idx) => {
              const selected = answers[idx];
              const options: { value: MedicalQuestionAnswer; label: string }[] = q.allowNotApplicable
                ? [
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                    { value: 'not_applicable', label: 'Not Applicable' },
                  ]
                : [
                    { value: 'yes', label: 'Yes' },
                    { value: 'no', label: 'No' },
                  ];

              return (
                <div
                  key={q.id}
                  className="bg-[#090A0D] border border-[#1E2028] rounded-2xl p-4 space-y-3"
                >
                  <div className="text-sm font-medium text-[#F4F5F7] leading-snug">
                    {q.question}
                  </div>
                  <div className={`grid gap-2.5 ${q.allowNotApplicable ? 'grid-cols-3' : 'grid-cols-2'}`}>
                    {options.map((opt) => {
                      const active = selected === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAnswerAt(idx, opt.value)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                            active
                              ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#E6C667] ring-1 ring-[#D4AF37]/40'
                              : 'bg-[#070709] border-[#272932] text-[#A0A7B4] hover:border-[#3D404F] hover:text-[#F4F5F7]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-[#D4AF37] border-[#D4AF37] text-[#070709]'
                                : 'border-[#4B5063] bg-transparent'
                            }`}
                          >
                            {active && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {selected === 'yes' && (
                    <input
                      type="text"
                      required
                      value={details[idx]}
                      onChange={(e) => setDetailAt(idx, e.target.value)}
                      placeholder="Please specify condition, medication, or injury details..."
                      className="w-full min-h-[42px] bg-[#070709] border border-[#D4AF37]/40 rounded-xl px-3 py-2 text-xs text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                    />
                  )}
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#1E2028] flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#8D95A3]">
              Answered {answers.filter(Boolean).length} of {MEDICAL_QUESTIONS.length} questions
            </span>
            <button
              type="submit"
              disabled={busy || !allAnswered}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm disabled:opacity-45 cursor-pointer flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{busy ? 'Saving Medical Screening...' : 'Save & Continue'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
