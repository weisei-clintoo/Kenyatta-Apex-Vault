import React, { useState } from 'react';
import {
  CheckCircle2,
  X,
  Copy,
  Check,
  Receipt,
  MessageSquareText,
  Smartphone,
  ShieldCheck,
  Building2,
  Store,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  Lock,
} from 'lucide-react';
import { Transaction } from '../types/banking';
import { formatCurrency, formatKenyaSmsTimestamp } from '../utils/formatters';
import { useBanking } from '../context/BankingContext';

interface TransactionSuccessModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onViewReceipt: (txId: string) => void;
  onOpenBalancePin?: () => void;
}

export const TransactionSuccessModal: React.FC<TransactionSuccessModalProps> = ({
  transaction,
  onClose,
  onViewReceipt,
  onOpenBalancePin,
}) => {
  const { isBalanceUnlocked, primaryMpesaPhone } = useBanking();
  const [copiedRef, setCopiedRef] = useState(false);

  if (!transaction) return null;

  const isDeposit = transaction.type === 'deposit';
  const isWithdrawal = transaction.type === 'withdrawal';
  const eatTimestamp = formatKenyaSmsTimestamp(transaction.timestamp);

  const channelLabel =
    transaction.channel === 'till'
      ? `M-Pesa Till ${transaction.tillNumber || '1878889'} (Store ${transaction.storeNumber || '1411049'})`
      : transaction.channel === 'mpesa'
      ? 'Safaricom M-Pesa Express'
      : transaction.channel === 'bank'
      ? transaction.channelDetails || 'Bank Clearing'
      : transaction.channel === 'internal'
      ? 'Kenyatta & Apex Internal Vault'
      : transaction.channel.toUpperCase();

  const fallbackSms = `${transaction.referenceCode} Confirmed. ${formatCurrency(
    transaction.netAmount,
    transaction.currency
  )} ${isDeposit ? 'received in' : isWithdrawal ? 'withdrawn from' : 'transferred via'} ${
    transaction.accountName
  } (${transaction.destination}) on ${eatTimestamp}. Transaction cost, ${formatCurrency(
    transaction.fee,
    transaction.currency
  )}.`;

  const displaySmsText = transaction.smsText || fallbackSms;

  const handleCopyRef = async () => {
    try {
      await navigator.clipboard.writeText(transaction.referenceCode);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Celebratory Verified Banner */}
        <div className="relative bg-gradient-to-br from-emerald-700 via-emerald-600 to-teal-700 text-white px-6 py-6 overflow-hidden">
          <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/15 transition-colors cursor-pointer"
            title="Close popup"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center shrink-0 shadow-inner">
              <CheckCircle2 className="w-7 h-7 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-0.5 rounded-full">
                  Transaction Confirmed
                </span>
                <span className="text-[11px] font-medium text-emerald-100">
                  {eatTimestamp} EAT
                </span>
              </div>

              <div className="mt-2 text-3xl sm:text-4xl font-black font-mono tabular-nums tracking-tight">
                {isDeposit ? '+' : isWithdrawal ? '-' : ''}
                {formatCurrency(transaction.grossAmount, transaction.currency)}
              </div>

              <div className="mt-1 text-xs text-emerald-100 flex items-center gap-1.5">
                {transaction.channel === 'till' ? (
                  <Store className="w-3.5 h-3.5 shrink-0" />
                ) : transaction.channel === 'bank' ? (
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                ) : isDeposit ? (
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                ) : isWithdrawal ? (
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate font-medium">{channelLabel}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Scrollable Details */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Reference & Mobile Code Sync Bar */}
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Transaction Reference Code
              </div>
              <div className="text-base font-mono font-black text-slate-900 dark:text-white tracking-wide">
                {transaction.referenceCode}
              </div>
              {transaction.mobileTransactionCode && (
                <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                  Synchronized with mobile code: {transaction.mobileTransactionCode}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyRef}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              {copiedRef ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-600">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>

          {/* Realistic Kenyan Mobile SMS Confirmation Bubble */}
          <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                <MessageSquareText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Official SMS Confirmation · {primaryMpesaPhone || 'Default Handset'}</span>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                  transaction.mobileSmsSent
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                <span>
                  {transaction.mobileSmsSent
                    ? `${transaction.smsProvider || "Africa's Talking"} (${
                        transaction.smsEnvironment === 'sandbox'
                          ? 'Sandbox Simulator'
                          : transaction.smsDeliveryStatus || 'Delivered'
                      })`
                    : 'Instant SMS Preview'}
                </span>
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-900/50 text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 shadow-2xs">
              {displaySmsText}
            </div>

            {(transaction.smsMessageId || transaction.smsDeliveryStatus) && (
              <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {transaction.smsMessageId ? `Msg ID: ${transaction.smsMessageId}` : 'SMS Dispatched'}
                  {transaction.smsDeliveryStatus ? ` · Status: ${transaction.smsDeliveryStatus}` : ''}
                  {transaction.smsCost ? ` · Cost: ${transaction.smsCost}` : ''}
                </span>
                <span>2FA: Verified</span>
              </div>
            )}
          </div>

          {/* Summary Grid */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                {isDeposit ? 'Source' : 'Destination'}
              </div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                {isDeposit ? transaction.source : transaction.destination}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Transaction Cost (Fee)
              </div>
              <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(transaction.fee, transaction.currency)}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Vault Account
              </div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                {transaction.accountName}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center justify-between">
                <span>Vault Balance After</span>
                {!isBalanceUnlocked && <Lock className="w-3 h-3 text-slate-400" />}
              </div>
              {isBalanceUnlocked ? (
                <div className="font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatCurrency(transaction.balanceAfter, transaction.currency)}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenBalancePin) {
                      onClose();
                      onOpenBalancePin();
                    }
                  }}
                  className="font-mono font-semibold text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 mt-0.5 flex items-center gap-1 cursor-pointer"
                >
                  <span>••••••</span>
                  <span className="text-[10px] font-sans underline">PIN Check</span>
                </button>
              )}
            </div>
          </div>

          {/* 2FA & Security Footer */}
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1">
            <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>2FA Cryptographically Verified</span>
            </span>
            <span className="font-mono uppercase">{transaction.twoFactorMethod}</span>
          </div>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onViewReceipt(transaction.id)}
              className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              <span>View Official Receipt</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
