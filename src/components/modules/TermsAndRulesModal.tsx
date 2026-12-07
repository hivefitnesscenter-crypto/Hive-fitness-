import { useState } from 'react';
import { ChevronDown, ChevronUp, FileCheck2, ShieldCheck, X } from 'lucide-react';
import {
  DEFAULT_AGREEMENT_VERSION,
  IMPORTANT_MEMBERSHIP_RULES,
  LEGAL_SECTIONS,
  type LegalSection,
  MEMBER_DECLARATION_TEXT,
} from '../../lib/agreementText';
import { acceptClientTermsAndRules } from '../../lib/hiveService';
import { type ClientProfile } from '../../types/hive';

interface TermsAndRulesModalProps {
  client?: ClientProfile | null;
  readOnlySection?: LegalSection['id'] | null;
  activeVersion?: string;
  onClose?: () => void;
  onAccepted?: () => Promise<void>;
}

export function TermsAndRulesModal({
  client,
  readOnlySection,
  activeVersion = DEFAULT_AGREEMENT_VERSION,
  onClose,
  onAccepted,
}: TermsAndRulesModalProps) {
  const isReadOnly = Boolean(readOnlySection);
  const [expandedId, setExpandedId] = useState<LegalSection['id'] | 'all'>(
    readOnlySection || 'terms',
  );
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!client || isReadOnly) return;
    if (!agreed) {
      setError('Please check the declaration confirmation box before continuing.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await acceptClientTermsAndRules({ client, version: activeVersion });
      if (onAccepted) await onAccepted();
      if (onClose) onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save acceptance.');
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
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
                HiveFitness Terms, Rules &amp; Policies
              </h3>
              <p className="text-xs text-[#8D95A3]">
                Version {activeVersion} · Open &amp; review each section before proceeding
              </p>
            </div>
          </div>
          {isReadOnly && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleAccept} className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {/* 4 Separate Openable Legal Sections */}
          <div className="space-y-2.5">
            {LEGAL_SECTIONS.map((sec) => {
              const isOpen = expandedId === sec.id || expandedId === 'all';
              return (
                <div
                  key={sec.id}
                  className="bg-[#090A0D] border border-[#22242D] rounded-2xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen && expandedId !== 'all' ? 'all' : sec.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#12141B] cursor-pointer"
                  >
                    <div>
                      <div className="font-display text-sm font-semibold text-[#E6C667]">
                        {sec.title}
                      </div>
                      <div className="text-[11px] text-[#8D95A3]">{sec.subtitle}</div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#8D95A3] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 pt-1 border-t border-[#1E2028] space-y-2 text-xs text-[#C0C5CE] leading-relaxed">
                      {sec.body.map((para, i) => (
                        <p key={i}>{para}</p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Important Membership Rules */}
          <div className="bg-[#090A0D] border border-[#D4AF37]/30 rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
              Important Membership Rules
            </div>
            <ul className="space-y-1.5 text-xs text-[#C0C5CE] leading-relaxed">
              {IMPORTANT_MEMBERSHIP_RULES.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>

          {/* Non-Refundable & Member Declaration */}
          {!isReadOnly ? (
            <div className="space-y-3">
              <div className="bg-[#15130C] border border-[#D4AF37]/40 rounded-xl p-4 text-xs text-[#F4E3A1] leading-relaxed">
                <strong>Member Declaration:</strong> {MEMBER_DECLARATION_TEXT}
              </div>

              <label className="flex items-start gap-3 p-4 rounded-xl bg-[#070709] border border-[#272932] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#D4AF37]"
                />
                <span className="text-xs text-[#F4F5F7] leading-relaxed">
                  <strong>I Agree</strong> — I accept the HiveFitness Terms &amp; Conditions, Privacy Policy, Company Rules &amp; Regulations, and Membership &amp; Non-Refundable Payment Policy.
                </span>
              </label>

              <button
                type="submit"
                disabled={busy || !agreed}
                className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Recording Acceptance...' : 'Accept & Continue to HiveFitness'}</span>
              </button>
            </div>
          ) : (
            onClose && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
                >
                  Close
                </button>
              </div>
            )
          )}
        </form>
      </div>
    </div>
  );
}
