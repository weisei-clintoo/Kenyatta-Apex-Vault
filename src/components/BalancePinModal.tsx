import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Lock,
  ShieldCheck,
  CheckCircle2,
  EyeOff,
  Smartphone,
  MessageSquareText,
  Delete,
  AlertCircle,
  Loader2,
  Wallet,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { formatCurrency, formatKenyaSmsTimestamp } from '../utils/formatters';

interface BalancePinModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAccountId?: string | null;
}

export const BalancePinModal: React.FC<BalancePinModalProps> = ({
  isOpen,
  onClose,
  initialAccountId = null,
}) => {
  const {
    accounts,
    activeCurrency,
    primaryMpesaPhone,
    securityConfig,
    unlockBalanceWithPin,
    lockBalance,
  } = useBanking();

  const [pin, setPin] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(initialAccountId || 'all');
  const [sendSms, setSendSms] = useState(true);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');
  const [verifiedResult, setVerifiedResult] = useState<{
    referenceCode?: string;
    smsText?: string;
    smsSent?: boolean;
    smsProvider?: string;
    smsEnvironment?: 'sandbox' | 'production';
    messageId?: string;
    checkedAt: string;
  } | null>(null);

  const hiddenInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
      setIsVerifying(false);
      setVerifiedResult(null);
      setSelectedAccountId(initialAccountId || 'all');
      setTimeout(() => hiddenInputRef.current?.focus(), 60);
    }
  }, [isOpen, initialAccountId]);

  if (!isOpen) return null;

  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const targetAccount =
    selectedAccountId !== 'all' ? accounts.find((a) => a.id === selectedAccountId) || null : null;

  const handleDigitPress = (digit: string) => {
    if (isVerifying || verifiedResult) return;
    setError('');
    setPin((prev) => (prev.length < 4 ? prev + digit : prev));
  };

  const handleBackspace = () => {
    if (isVerifying || verifiedResult) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleVerifyPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pin.length !== 4 || isVerifying) return;

    setIsVerifying(true);
    setError('');

    const res = await unlockBalanceWithPin(pin, {
      sendSms,
      accountId: selectedAccountId !== 'all' ? selectedAccountId : undefined,
    });

    setIsVerifying(false);

    if (!res.success) {
      setError(res.error || 'Incorrect 4-digit PIN. Please try again.');
      setPin('');
      setTimeout(() => hiddenInputRef.current?.focus(), 50);
      return;
    }

    setVerifiedResult({
      referenceCode: res.referenceCode,
      smsText: res.smsText,
      smsSent: res.smsSent,
      smsProvider: res.smsProvider,
      smsEnvironment: res.smsEnvironment,
      messageId: res.messageId,
      checkedAt: new Date().toISOString(),
    });
  };

  const smsDestination = primaryMpesaPhone || securityConfig.registeredPhone || '+254797736534';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center">
              {verifiedResult ? <CheckCircle2 className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight">
                {verifiedResult ? 'Account Balance Verified' : 'Check Account Balance'}
              </h3>
              <p className="text-[11px] text-slate-400">
                {verifiedResult
                  ? `Authenticated · ${formatKenyaSmsTimestamp(verifiedResult.checkedAt)} EAT`
                  : 'Enter your 4-digit Vault PIN to view balances'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {!verifiedResult ? (
          <form onSubmit={handleVerifyPin} className="p-5 space-y-5 overflow-y-auto">
            {/* Account scope selector */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                Balance Inquiry Scope
              </label>
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                className="w-full text-xs font-semibold py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="all">All Vault Accounts (Consolidated Liquidity)</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.accountNumber})
                  </option>
                ))}
              </select>
            </div>

            {/* 4-Digit Masked PIN Slots */}
            <div
              onClick={() => hiddenInputRef.current?.focus()}
              className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-text"
            >
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-3">
                <span className="font-semibold flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Vault Security PIN</span>
                </span>
                <span className="font-mono">Default: 1234</span>
              </div>

              <input
                ref={hiddenInputRef}
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin}
                onChange={(e) => {
                  setError('');
                  setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                }}
                className="sr-only"
                aria-label="4-Digit Vault PIN"
              />

              <div className="grid grid-cols-4 gap-3 max-w-[240px] mx-auto">
                {[0, 1, 2, 3].map((idx) => {
                  const filled = idx < pin.length;
                  const active = idx === pin.length;
                  return (
                    <div
                      key={idx}
                      className={`h-13 rounded-xl border-2 flex items-center justify-center font-mono text-2xl font-black transition-all ${
                        filled
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 shadow-xs'
                          : active
                          ? 'border-slate-900 dark:border-white bg-white dark:bg-slate-900'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-300'
                      }`}
                    >
                      {filled ? '•' : ''}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Clickable Keypad */}
            <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleDigitPress(digit)}
                  className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-mono font-bold text-base transition-colors cursor-pointer active:scale-95"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPin('');
                  setError('');
                }}
                className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 text-xs font-bold transition-colors cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handleDigitPress('0')}
                className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white font-mono font-bold text-base transition-colors cursor-pointer active:scale-95"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                className="py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
                title="Backspace"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>

            {/* SMS confirmation option */}
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={sendSms}
                onChange={(e) => setSendSms(e.target.checked)}
                className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Send balance confirmation SMS to {smsDestination}</span>
                </span>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Dispatches an official balance enquiry alert via Africa&apos;s Talking & in-app notifications.
                </span>
              </div>
            </label>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={pin.length !== 4 || isVerifying}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying PIN & Fetching Balance...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify PIN & Check Balance</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="p-5 space-y-4 overflow-y-auto">
            {/* Verified Balance Summary */}
            <div className="p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="uppercase tracking-wider font-semibold">
                  {targetAccount ? targetAccount.name : 'Consolidated Vault Balance'}
                </span>
                <span className="font-mono text-emerald-400 font-bold">
                  REF: {verifiedResult.referenceCode}
                </span>
              </div>

              <div className="text-3xl font-black font-mono tabular-nums text-emerald-400">
                {formatCurrency(
                  targetAccount ? targetAccount.balance : totalBalance,
                  targetAccount ? targetAccount.currency : activeCurrency
                )}
              </div>

              <div className="pt-3 border-t border-slate-800 space-y-2">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className={`flex items-center justify-between text-xs ${
                      targetAccount && targetAccount.id === acc.id
                        ? 'text-white font-bold'
                        : 'text-slate-300'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="truncate">{acc.name}</span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums shrink-0 ml-2">
                      {formatCurrency(acc.balance, acc.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Realistic Kenyan SMS Inquiry Preview */}
            {verifiedResult.smsText && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                    <MessageSquareText className="w-3.5 h-3.5 text-emerald-600" />
                    <span>MPESA · APEX VAULT SMS</span>
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200">
                    {verifiedResult.smsSent
                      ? `${verifiedResult.smsProvider || "Africa's Talking"} (${verifiedResult.smsEnvironment || 'sandbox'})`
                      : 'In-App SMS Notice'}
                  </span>
                </div>
                <p className="text-xs font-mono leading-relaxed text-slate-800 dark:text-slate-200 bg-white/80 dark:bg-slate-900/70 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/50">
                  {verifiedResult.smsText}
                </p>
                {verifiedResult.messageId && (
                  <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                    Gateway Message ID: {verifiedResult.messageId}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  lockBalance();
                  onClose();
                }}
                className="py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <EyeOff className="w-3.5 h-3.5" />
                <span>Hide & Close</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                View on Dashboard
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
