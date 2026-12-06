import { Download, FileCheck2, Printer, X } from 'lucide-react';
import { type AgreementAcceptanceRecord } from '../../types/hive';

interface AgreementViewerModalProps {
  record: AgreementAcceptanceRecord;
  onClose: () => void;
}

export function AgreementViewerModal({ record, onClose }: AgreementViewerModalProps) {
  function handleDownloadHtml() {
    const safeSnapshot = record.agreementSnapshot
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>HIGH FITNESS Agreement - ${record.memberCode}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111; max-width: 820px; margin: 32px auto; padding: 0 20px; line-height: 1.55; }
    h1 { margin-bottom: 4px; }
    .meta { border: 1px solid #ccc; border-radius: 8px; padding: 14px; margin: 16px 0; background: #f8f8f8; font-size: 13px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; }
    pre { white-space: pre-wrap; font-family: inherit; background: #fff; border: 1px solid #ddd; padding: 16px; border-radius: 8px; font-size: 13px; }
    .sig { margin-top: 16px; padding: 12px; border-top: 2px solid #111; }
  </style>
</head>
<body>
  <h1>HIGH FITNESS — Digital Membership Agreement Record</h1>
  <div>Immutable Acceptance Certificate · Reference: <strong>${record.acceptanceId}</strong></div>
  <div class="meta grid">
    <div><strong>Member Name:</strong> ${record.memberFullName}</div>
    <div><strong>Member ID:</strong> ${record.memberCode}</div>
    <div><strong>Mobile Number:</strong> ${record.mobileNumber}</div>
    <div><strong>Membership Plan:</strong> ${record.membershipPlan}</div>
    <div><strong>Agreement ID:</strong> ${record.agreementId}</div>
    <div><strong>Agreement Version:</strong> ${record.agreementVersion}</div>
    <div><strong>Acceptance Status:</strong> ${record.acceptanceStatus.toUpperCase()}</div>
    <div><strong>IST Date &amp; Time:</strong> ${record.acceptanceDateIST} · ${record.acceptanceTimeIST} (${record.timeZone})</div>
    <div><strong>Server UTC Timestamp:</strong> ${record.serverTimestampUtc}</div>
    <div><strong>Recorded IP Address:</strong> ${record.ipAddress}</div>
  </div>
  <pre>${safeSnapshot}</pre>
  <div class="sig">
    <div><strong>Electronic Signature:</strong> <em>${record.digitalSignature}</em></div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `HIGH_FITNESS_Agreement_${record.memberCode}_${record.agreementVersion}.html`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Immutable Digital Agreement Acceptance Record
              </h3>
              <p className="text-xs text-[#8D95A3] font-mono">
                {record.acceptanceId} · {record.agreementVersion}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#090A0D] border border-[#1E2028] rounded-xl p-4">
            <div>
              <span className="text-[#8D95A3] block">Member Full Name</span>
              <span className="font-semibold text-[#F4F5F7]">{record.memberFullName}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Member ID</span>
              <span className="font-mono font-semibold text-[#E6C667]">{record.memberCode}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Mobile Number</span>
              <span className="font-mono text-[#F4F5F7]">{record.mobileNumber}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Membership Plan</span>
              <span className="text-[#F4F5F7]">{record.membershipPlan}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Agreement Version &amp; ID</span>
              <span className="font-mono text-[#F4F5F7]">
                {record.agreementVersion} ({record.agreementId})
              </span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Acceptance Status</span>
              <span className="font-semibold text-[#86EFAC] uppercase">{record.acceptanceStatus}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Acceptance Date &amp; Time ({record.timeZone})</span>
              <span className="font-mono tabular-nums text-[#F4F5F7]">
                {record.acceptanceDateIST} · {record.acceptanceTimeIST}
              </span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Server UTC Timestamp</span>
              <span className="font-mono text-[#C0C5CE]">{record.serverTimestampUtc}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Digital Signature</span>
              <span className="font-serif italic text-sm text-[#E6C667]">{record.digitalSignature}</span>
            </div>
            <div>
              <span className="text-[#8D95A3] block">Lawful IP Address</span>
              <span className="font-mono text-[#C0C5CE]">{record.ipAddress || 'Unavailable'}</span>
            </div>
          </div>

          <div className="bg-[#070709] border border-[#22242D] rounded-xl p-4 whitespace-pre-wrap leading-relaxed text-[#C0C5CE] max-h-72 overflow-y-auto">
            {record.agreementSnapshot}
          </div>

          <div className="flex flex-wrap gap-3 justify-end pt-2 border-t border-[#1E2028]">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Record</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Accepted Agreement</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
