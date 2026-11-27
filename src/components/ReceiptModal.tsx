import React, { useState } from 'react';
import {
  X,
  Printer,
  Copy,
  Check,
  ShieldCheck,
  QrCode,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Pencil,
} from 'lucide-react';
import { Transaction } from '../types/banking';
import { useBanking } from '../context/BankingContext';
import { formatCurrency, formatDateTime } from '../utils/formatters';

interface ReceiptModalProps {
  transaction: Transaction | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ transaction, onClose }) => {
  const { updateTransactionReference } = useBanking();
  const [copied, setCopied] = useState(false);
  const [isEditingRef, setIsEditingRef] = useState(false);
  const [refDraft, setRefDraft] = useState('');

  if (!transaction) return null;

  const handleCopyRef = () => {
    navigator.clipboard.writeText(transaction.referenceCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  const isDeposit = transaction.type === 'deposit';
  const isWithdrawal = transaction.type === 'withdrawal';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-hidden">
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden print:shadow-none print:border-none print:m-0 print:max-h-none">
        {/* Receipt Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900 z-10 print:hidden">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Electronic Transaction Voucher
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            title="Close window"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Voucher Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Bank Branding Wordmark & Status */}
          <div className="text-center space-y-1 border-b border-dashed border-slate-200 dark:border-slate-800 pb-5">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full mb-1 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white">
              {isDeposit ? (
                <ArrowDownLeft className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
              ) : isWithdrawal ? (
                <ArrowUpRight className="w-6 h-6 text-slate-900 dark:text-slate-200" />
              ) : (
                <ArrowLeftRight className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              )}
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Kenyatta & Apex Vault
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real-Time Settlement & Ledger Audit Trail
            </p>

            <div className="pt-2">
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                SETTLEMENT COMPLETED
              </span>
            </div>
          </div>

          {/* Amount Display */}
          <div className="text-center">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isDeposit ? 'Net Credited Amount' : isWithdrawal ? 'Total Debited Amount' : 'Transfer Amount'}
            </div>
            <div className="text-3xl font-extrabold text-slate-900 dark:text-white font-mono tabular-nums mt-1">
              {isDeposit ? '+' : isWithdrawal ? '-' : ''}
              {formatCurrency(transaction.grossAmount, transaction.currency)}
            </div>
          </div>

          {/* Ledger Metadata Details */}
          <div className="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 space-y-2.5 text-xs border border-slate-100 dark:border-slate-800">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400">Reference Number</span>
              {isEditingRef ? (
                <div className="flex items-center gap-1 print:hidden">
                  <input
                    type="text"
                    value={refDraft}
                    onChange={(e) =>
                      setRefDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                    }
                    placeholder="Mobile Tx Code"
                    maxLength={24}
                    autoFocus
                    className="w-32 px-2 py-1 text-xs font-mono font-bold uppercase rounded border border-emerald-400 dark:border-emerald-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (refDraft.trim()) {
                        updateTransactionReference(transaction.id, refDraft.trim());
                      }
                      setIsEditingRef(false);
                    }}
                    className="px-2 py-1 text-[10px] font-bold bg-emerald-600 text-white rounded cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingRef(false)}
                    className="px-1.5 py-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 dark:text-white">
                  <span>{transaction.referenceCode}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRefDraft(transaction.referenceCode);
                      setIsEditingRef(true);
                    }}
                    className="p-1 text-slate-400 hover:text-emerald-600 cursor-pointer print:hidden"
                    title="Match mobile transaction code"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyRef}
                    className="p-1 hover:text-emerald-600 cursor-pointer print:hidden"
                    title="Copy reference code"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              )}
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Date & Timestamp</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {formatDateTime(transaction.timestamp)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Payment Channel</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 capitalize">
                {transaction.channel.toUpperCase()} ({transaction.channelDetails})
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Source / Origin</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                {transaction.source}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">Destination</span>
              <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[200px]">
                {transaction.destination}
              </span>
            </div>

            {transaction.settlementNotice && (
              <div
                className={`p-2.5 rounded-lg border text-[11px] leading-snug ${
                  transaction.settlementMode === 'daraja_b2b' ||
                  transaction.settlementMode === 'paypal_payout' ||
                  transaction.mobileSmsSent
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                }`}
              >
                <div className="font-bold mb-0.5">
                  {transaction.settlementMode === 'paypal_payout'
                    ? `PayPal Payouts API (${transaction.paypalPayoutStatus || 'SUBMITTED'})`
                    : transaction.settlementMode === 'daraja_b2b'
                    ? 'Live Safaricom B2B Dispatched'
                    : transaction.mobileSmsSent
                    ? 'Vault Ledger & SMS Confirmation Dispatched'
                    : 'Vault Ledger Recorded'}
                </div>
                <div>{transaction.settlementNotice}</div>
                {transaction.settlementMode === 'paypal_payout' && transaction.paypalBatchId && (
                  <div className="mt-1 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/60 font-mono text-[10px] space-y-0.5">
                    <div>Batch ID: {transaction.paypalBatchId}</div>
                    {transaction.paypalTransactionId && (
                      <div>PayPal Tx ID: {transaction.paypalTransactionId}</div>
                    )}
                    {transaction.paypalAmount && transaction.paypalCurrency && (
                      <div>
                        Settled Amount: {transaction.paypalCurrency}{' '}
                        {transaction.paypalAmount.toFixed(2)}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {transaction.notes && (
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-2">
                <span className="text-slate-500 dark:text-slate-400">Memo</span>
                <span className="italic text-slate-700 dark:text-slate-300">
                  {transaction.notes}
                </span>
              </div>
            )}
          </div>

          {/* Fee & Balance Reconciliation */}
          <div className="space-y-1.5 text-xs px-1">
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>Gross Amount:</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {formatCurrency(transaction.grossAmount, transaction.currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>Transaction Fee:</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {transaction.fee === 0 ? 'KES 0.00 (Zero Fee)' : formatCurrency(transaction.fee, transaction.currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-500 dark:text-slate-400">
              <span>Net Settlement:</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {formatCurrency(transaction.netAmount, transaction.currency)}
              </span>
            </div>
            <div className="flex justify-between font-bold border-t border-slate-200 dark:border-slate-800 pt-2 text-slate-900 dark:text-white">
              <span>Reconciled Balance After:</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(transaction.balanceAfter, transaction.currency)}
              </span>
            </div>
          </div>

          {/* 2FA Verification Watermark */}
          <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 rounded-xl flex items-center gap-3 text-xs text-emerald-800 dark:text-emerald-300">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="flex-1">
              <div className="font-semibold">Cryptographically Verified (2FA)</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Authorized via {transaction.twoFactorMethod.toUpperCase()} · Instant ledger synchronized
              </div>
            </div>
            <QrCode className="w-7 h-7 text-slate-400 opacity-60" />
          </div>

        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/90 flex items-center gap-3 shrink-0 print:hidden z-10">
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-600 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print Voucher</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 text-xs font-bold text-white bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 rounded-xl transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
