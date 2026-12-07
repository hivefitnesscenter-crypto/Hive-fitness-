import { X, Printer } from 'lucide-react';
import { type PaymentRecord } from '../../types/hive';
import { HIVE_LOGO_URL, resolveBrandLogoUrl } from '../SplashScreen';

interface ReceiptModalProps {
  payment: PaymentRecord;
  currencyCode: string;
  logoUrl?: string;
  gymName?: string;
  onClose: () => void;
}

export function ReceiptModal({
  payment,
  currencyCode,
  logoUrl,
  gymName,
  onClose,
}: ReceiptModalProps) {
  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = gymName?.trim() && gymName.trim().toUpperCase() !== 'HIGH FITNESS' ? gymName.trim() : 'HiveFitness';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
            Official Payment Receipt
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm">
          <div className="flex items-center justify-between border-b border-[#1E2028] pb-4">
            <div className="flex items-center gap-3">
              <img
                src={activeLogo}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                    e.currentTarget.src = HIVE_LOGO_URL;
                  }
                }}
                className="w-14 h-10 rounded-lg object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
              />
              <div>
                <div className="font-display font-bold text-[#F4F5F7]">{displayName}</div>
                <div className="text-xs font-mono text-[#E6C667]">{payment.receiptNumber}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-[#8D95A3]">Date</div>
              <div className="font-mono tabular-nums text-xs text-[#F4F5F7]">{payment.dateKey}</div>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Member</span>
              <span className="font-medium text-[#F4F5F7]">
                {payment.clientName} {payment.memberCode ? `(${payment.memberCode})` : ''}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Payment Method</span>
              <span className="uppercase font-medium text-[#C0C5CE]">
                {payment.paymentMethod.replace('_', ' ')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Status</span>
              <span className="uppercase font-semibold text-[#E6C667]">{payment.status}</span>
            </div>
            {payment.transactionRef && (
              <div className="flex justify-between">
                <span className="text-[#8D95A3]">Transaction Ref</span>
                <span className="font-mono text-[#C0C5CE]">{payment.transactionRef}</span>
              </div>
            )}
            {payment.razorpayPaymentId && (
              <div className="flex justify-between">
                <span className="text-[#8D95A3]">Razorpay ID</span>
                <span className="font-mono text-[#C0C5CE]">{payment.razorpayPaymentId}</span>
              </div>
            )}
          </div>

          <div className="bg-[#070709] border border-[#1E2028] rounded-xl p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Original Price</span>
              <span className="font-mono tabular-nums text-[#F4F5F7]">
                {currencyCode} {payment.originalAmount.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">
                {displayName} Discount ({payment.discountPercent}%)
              </span>
              <span className="font-mono tabular-nums text-[#86EFAC]">
                -{currencyCode} {payment.discountAmount.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#1E2028] font-semibold text-sm">
              <span className="text-[#F4F5F7]">Final Amount</span>
              <span className="font-mono tabular-nums text-[#E6C667]">
                {currencyCode} {payment.finalAmount.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Amount Paid</span>
              <span className="font-mono tabular-nums text-[#F4F5F7]">
                {currencyCode} {payment.paidAmount.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Balance Due</span>
              <span className="font-mono tabular-nums text-[#FCA5A5]">
                {currencyCode} {payment.balanceAfter.toFixed(2)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center justify-center gap-2 hover:border-[#D4AF37] cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Receipt</span>
          </button>
        </div>
      </div>
    </div>
  );
}
