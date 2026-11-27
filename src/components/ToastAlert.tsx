import React from 'react';
import {
  X,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ShieldCheck,
  Bell,
  ArrowRight,
  Wallet,
  MessageSquareText,
  Smartphone,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { PushNotification } from '../types/banking';
import { formatKenyaSmsTimestamp } from '../utils/formatters';

interface ToastAlertProps {
  onSelectTxById: (txId: string) => void;
}

export const ToastAlert: React.FC<ToastAlertProps> = ({ onSelectTxById }) => {
  const { activeToast, dismissNotificationToast } = useBanking();

  if (!activeToast) return null;

  const getIcon = (type: PushNotification['type']) => {
    switch (type) {
      case 'deposit':
        return <ArrowDownLeft className="w-5 h-5 text-emerald-400" />;
      case 'withdrawal':
        return <ArrowUpRight className="w-5 h-5 text-rose-400" />;
      case 'transfer':
        return <ArrowLeftRight className="w-5 h-5 text-blue-400" />;
      case 'balance':
        return <Wallet className="w-5 h-5 text-amber-400" />;
      case 'security':
        return <ShieldCheck className="w-5 h-5 text-amber-400" />;
      default:
        return <Bell className="w-5 h-5 text-slate-300" />;
    }
  };

  const displayBody = activeToast.smsText || activeToast.message;
  const senderHeader = activeToast.senderTag || 'MPESA · APEX VAULT SMS';
  const eatTime = formatKenyaSmsTimestamp(activeToast.timestamp);

  return (
    <div className="fixed bottom-5 right-5 z-50 w-[calc(100%-2.5rem)] max-w-md pointer-events-auto animate-slide-up">
      <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-emerald-500/40 flex items-start gap-3.5">
        <div className="p-2.5 rounded-xl bg-slate-800 border border-slate-700 text-slate-100 shrink-0">
          {getIcon(activeToast.type)}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 mb-1">
            <span className="font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
              <MessageSquareText className="w-3 h-3" />
              <span>{senderHeader}</span>
            </span>
            <span className="font-mono shrink-0">{eatTime}</span>
          </div>

          <h4 className="text-xs font-bold text-white tracking-tight">
            {activeToast.title}
          </h4>

          <p className="text-[11px] font-mono leading-relaxed text-slate-200 bg-slate-800/70 border border-slate-700/80 rounded-xl p-2.5 mt-1.5 break-words">
            {displayBody}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            {activeToast.smsSent ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300 bg-emerald-950/70 border border-emerald-700/50 px-2 py-0.5 rounded-full">
                <Smartphone className="w-3 h-3" />
                <span>
                  {activeToast.smsProvider || "Africa's Talking"} (
                  {activeToast.smsEnvironment === 'sandbox' ? 'Sandbox Simulator' : 'SMS Sent'})
                </span>
              </span>
            ) : activeToast.referenceCode ? (
              <span className="text-[10px] font-mono text-slate-400">
                Ref: {activeToast.referenceCode}
              </span>
            ) : (
              <span />
            )}

            {activeToast.transactionId && (
              <button
                type="button"
                onClick={() => {
                  if (activeToast.transactionId) {
                    onSelectTxById(activeToast.transactionId);
                    dismissNotificationToast(activeToast.id);
                  }
                }}
                className="text-xs font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer ml-auto"
              >
                <span>View Confirmation</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => dismissNotificationToast(activeToast.id)}
          className="text-slate-400 hover:text-slate-200 p-1 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
