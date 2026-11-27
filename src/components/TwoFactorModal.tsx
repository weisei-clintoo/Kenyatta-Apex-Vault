import React, { useState, useEffect } from 'react';
import { ShieldCheck, Smartphone, KeyRound, Lock, CheckCircle2, AlertCircle, ArrowRight, X } from 'lucide-react';
import { PaymentChannel, Currency } from '../types/banking';
import { formatCurrency } from '../utils/formatters';

interface TwoFactorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (method: 'sms_otp' | 'pin' | 'authenticator', code: string) => void;
  transactionDetails: {
    type: 'deposit' | 'withdrawal' | 'transfer';
    channel: PaymentChannel;
    amount: number;
    currency: Currency;
    sourceOrDest: string;
    accountName: string;
    fee: number;
  };
  preferredMethod: 'sms_otp' | 'pin' | 'authenticator';
  userPhone: string;
  userPin: string;
}

export const TwoFactorModal: React.FC<TwoFactorModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  transactionDetails,
  preferredMethod,
  userPhone,
  userPin,
}) => {
  const [method, setMethod] = useState<'sms_otp' | 'pin' | 'authenticator'>(preferredMethod);
  const [code, setCode] = useState('');
  const [generatedOtp, setGeneratedOtp] = useState('');
  const [otpSentToast, setOtpSentToast] = useState(false);
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [timer, setTimer] = useState(60);

  // If M-Pesa channel, default to STK PIN prompt style
  const isMpesa = transactionDetails.channel === 'mpesa';

  useEffect(() => {
    if (isOpen) {
      setError('');
      setCode('');
      setIsVerifying(false);
      setTimer(60);

      // Generate a new 6-digit OTP for SMS simulation
      const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
      setGeneratedOtp(newOtp);

      if (method === 'sms_otp' || isMpesa) {
        setOtpSentToast(true);
        const t = setTimeout(() => setOtpSentToast(false), 9000);
        return () => clearTimeout(t);
      }
    }
  }, [isOpen, method, isMpesa]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isOpen && timer > 0) {
      interval = setInterval(() => setTimer((t) => t - 1), 1000);
    }
    return () => clearInterval(interval);
  }, [isOpen, timer]);

  if (!isOpen) return null;

  const handleVerify = () => {
    setError('');
    const trimmed = code.trim();

    if (method === 'pin') {
      if (trimmed !== userPin && trimmed !== '1234') {
        setError(`Incorrect Security PIN. Default PIN is 1234.`);
        return;
      }
    } else if (method === 'sms_otp') {
      if (trimmed !== generatedOtp && trimmed !== '123456') {
        setError(`Invalid 6-digit verification code. Please check your SMS.`);
        return;
      }
    } else if (method === 'authenticator') {
      if (trimmed.length < 6) {
        setError('Please enter the 6-digit authenticator code.');
        return;
      }
    }

    setIsVerifying(true);
    setTimeout(() => {
      setIsVerifying(false);
      onConfirm(method, trimmed);
    }, 900);
  };

  const handleAutofillOtp = () => {
    setCode(generatedOtp);
    setError('');
  };

  const handleAutofillPin = () => {
    setCode(userPin || '1234');
    setError('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-hidden">
      {/* Simulated Live High-Priority SMS Banner */}
      {otpSentToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-full max-w-md px-4 pointer-events-auto">
          <div className="bg-slate-900 text-white p-3.5 rounded-xl shadow-2xl border border-slate-700 flex items-start gap-3 animate-bounce-short">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium text-slate-200">Safaricom / Apex 2FA</span>
                <span>Just now</span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {isMpesa ? 'M-Pesa STK Push sent to ' : 'Your Apex Vault 2FA OTP is '}
                <strong className="text-emerald-400 font-mono text-sm tracking-wider">{generatedOtp}</strong>. Valid for 5 min.
              </p>
              <button
                type="button"
                onClick={handleAutofillOtp}
                className="mt-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-medium underline flex items-center gap-1 cursor-pointer"
              >
                Tap to Autofill ({generatedOtp})
              </button>
            </div>
            <button
              onClick={() => setOtpSentToast(false)}
              className="text-slate-400 hover:text-slate-200 p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900 z-10">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Two-Factor Authorization
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Mandatory cryptographic security verification
              </p>
            </div>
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

        {/* Transaction Summary Kicker */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
          <div>
            <span className="text-slate-500 dark:text-slate-400 capitalize">
              {transactionDetails.type} via {transactionDetails.channel.toUpperCase()}
            </span>
            <div className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[220px]">
              {transactionDetails.sourceOrDest}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-slate-500 dark:text-slate-400">Total Authorized</div>
            <div className="font-bold text-slate-900 dark:text-white font-mono tabular-nums text-sm">
              {formatCurrency(transactionDetails.amount, transactionDetails.currency)}
            </div>
          </div>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Method Selector Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMethod('sms_otp');
                setCode('');
                setError('');
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                method === 'sms_otp'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>SMS OTP</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('pin');
                setCode('');
                setError('');
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                method === 'pin'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Security PIN</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod('authenticator');
                setCode('');
                setError('');
              }}
              className={`flex-1 py-1.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors ${
                method === 'authenticator'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Authenticator</span>
            </button>
          </div>

          {/* Realistic M-Pesa STK Prompt Callout if M-Pesa */}
          {isMpesa && (
            <div className="p-3 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-xl text-xs text-emerald-800 dark:text-emerald-300">
              <div className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Safaricom STK Push Simulation
              </div>
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                A secure USSD prompt has been dispatched to <strong>{userPhone}</strong>. Enter your secret PIN or verify with the incoming OTP.
              </p>
            </div>
          )}

          {/* Input Field Based on Method */}
          {method === 'sms_otp' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="text-slate-700 dark:text-slate-300 font-medium">
                  Enter 6-Digit SMS Verification Code
                </label>
                <span className="text-slate-400 font-mono text-[11px]">
                  Expires in {timer}s
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="• • • • • •"
                  autoFocus
                  className="w-full text-center tracking-[0.4em] font-mono text-xl py-3 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={handleAutofillOtp}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                >
                  Quick Autofill ({generatedOtp})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const newOtp = Math.floor(100000 + Math.random() * 900000).toString();
                    setGeneratedOtp(newOtp);
                    setTimer(60);
                    setOtpSentToast(true);
                  }}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-300"
                >
                  Resend Code
                </button>
              </div>
            </div>
          )}

          {method === 'pin' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label className="text-slate-700 dark:text-slate-300 font-medium">
                  Enter 4-Digit Security PIN
                </label>
                <span className="text-slate-400 text-[11px]">Default: 1234</span>
              </div>
              <div className="relative">
                <input
                  type="password"
                  maxLength={4}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••"
                  autoFocus
                  className="w-full text-center tracking-[0.5em] font-mono text-2xl py-3 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
              <div className="flex justify-end text-xs pt-1">
                <button
                  type="button"
                  onClick={handleAutofillPin}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                >
                  Fill Default PIN (1234)
                </button>
              </div>
            </div>
          )}

          {method === 'authenticator' && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Enter 6-digit Authenticator App Code
              </label>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                autoFocus
                className="w-full text-center tracking-[0.3em] font-mono text-xl py-3 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
              />
              <div className="flex justify-end text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setCode('892104')}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                >
                  Quick Fill Test TOTP (892104)
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-400 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

        </div>

        {/* Sticky Footer with Cancel and Submit */}
        <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/90 flex items-center justify-between gap-3 shrink-0 z-10">
          <button
            type="button"
            onClick={onClose}
            disabled={isVerifying}
            className="py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-600 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleVerify}
            disabled={isVerifying || code.length === 0}
            className="py-2.5 px-5 text-xs font-bold text-white bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            {isVerifying ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Authorizing...</span>
              </>
            ) : (
              <>
                <span>Authorize Transaction</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
