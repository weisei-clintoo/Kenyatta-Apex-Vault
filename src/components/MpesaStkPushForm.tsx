import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Send,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Settings,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { formatCurrency } from '../utils/formatters';
import { MpesaStkPushPrompt } from './MpesaStkPushPrompt';
import confetti from 'canvas-confetti';

interface MpesaStkPushFormProps {
  onSuccessTx?: (txId: string) => void;
  className?: string;
  defaultPhone?: string;
}

export interface StkPushResponse {
  success: boolean;
  darajaApiExecuted?: boolean;
  darajaError?: string | null;
  darajaResponse?: unknown;
  referenceCode?: string;
  checkoutRequestId?: string;
  shortCode?: string;
  partyB?: string;
  transactionType?: 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline';
  environment?: string;
  eatTimestamp?: string;
  callbackUrl?: string;
  callbackAuthGated?: boolean;
  phone?: string;
  amount?: number;
  customerMessage?: string;
  timestamp?: string;
  error?: string;
}

function normalizeKenyanMsisdn(raw: string): string {
  let cleaned = raw.replace(/\D/g, '');
  if (cleaned.startsWith('2540')) cleaned = '254' + cleaned.slice(4);
  else if (cleaned.startsWith('0')) cleaned = '254' + cleaned.slice(1);
  else if (cleaned.startsWith('7') || cleaned.startsWith('1')) cleaned = '254' + cleaned;
  return cleaned;
}

export const MpesaStkPushForm: React.FC<MpesaStkPushFormProps> = ({
  onSuccessTx,
  className = '',
  defaultPhone,
}) => {
  const {
    accounts,
    registeredMpesa,
    primaryMpesaPhone,
    setPrimaryMpesaPhone,
    executeDeposit,
    isBalanceUnlocked,
  } = useBanking();

  // Basic state management for input handling
  const [phoneNumber, setPhoneNumber] = useState<string>(
    defaultPhone || primaryMpesaPhone || registeredMpesa[0]?.phoneNumber.replace(/\s+/g, '') || '+254797736534'
  );
  const [saveAsRegisteredPhone, setSaveAsRegisteredPhone] = useState<boolean>(true);
  const [amount, setAmount] = useState<string>('100');
  const [accountReference, setAccountReference] = useState<string>('ApexVault');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(accounts[0]?.id || 'main');

  // Custom Safaricom Daraja Credentials (Optional power-user feature)
  const [showAdvancedCredentials, setShowAdvancedCredentials] = useState<boolean>(false);
  const [customShortcode, setCustomShortcode] = useState<string>('1411049');
  const [customPartyB, setCustomPartyB] = useState<string>('1878889');
  const [customPasskey, setCustomPasskey] = useState<string>('');
  const [customConsumerKey, setCustomConsumerKey] = useState<string>('');
  const [customConsumerSecret, setCustomConsumerSecret] = useState<string>('');
  const [customCallbackUrl, setCustomCallbackUrl] = useState<string>('');
  const [customEnv, setCustomEnv] = useState<'production' | 'sandbox'>('production');
  const [transactionType, setTransactionType] = useState<'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'>('CustomerBuyGoodsOnline');

  // Request & Response state management
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successResponse, setSuccessResponse] = useState<StkPushResponse | null>(null);

  // STK Prompt interactive modal state
  const [isPromptOpen, setIsPromptOpen] = useState<boolean>(false);

  // Sync if primaryMpesaPhone changes
  useEffect(() => {
    if (primaryMpesaPhone && !defaultPhone) {
      setPhoneNumber(primaryMpesaPhone.trim());
    }
  }, [primaryMpesaPhone, defaultPhone]);

  // Sync gateway routing defaults from local overrides or server /api/mpesa/status
  useEffect(() => {
    let loadedLocal = false;
    try {
      localStorage.removeItem('apex_mpesa_gateway_config');
      const saved = localStorage.getItem('apex_mpesa_gateway_config_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.shortCode) setCustomShortcode(parsed.shortCode);
        if (parsed.partyB !== undefined) setCustomPartyB(parsed.partyB);
        if (parsed.transactionType === 'CustomerBuyGoodsOnline' || parsed.transactionType === 'CustomerPayBillOnline') {
          setTransactionType(parsed.transactionType);
        }
        if (parsed.env === 'production' || parsed.env === 'sandbox') {
          setCustomEnv(parsed.env);
        }
        loadedLocal = true;
      }
    } catch {
      // ignore storage errors
    }

    if (!loadedLocal) {
      fetch('/api/mpesa/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (!s) return;
          if (s.shortCode) setCustomShortcode(s.shortCode);
          if (s.partyB) setCustomPartyB(s.partyB);
          if (s.transactionType === 'CustomerBuyGoodsOnline' || s.transactionType === 'CustomerPayBillOnline') {
            setTransactionType(s.transactionType);
          }
          if (s.environment === 'sandbox' || s.environment === 'production') {
            setCustomEnv(s.environment);
          }
        })
        .catch(() => {
          // ignore offline status check
        });
    }
  }, []);

  const targetAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0];
  const parsedAmount = parseFloat(amount) || 0;
  const formattedPreviewMsisdn = normalizeKenyanMsisdn(phoneNumber);
  const isMsisdnValid = /^254[71]\d{8}$/.test(formattedPreviewMsisdn);

  // Validation function
  const validateForm = (): boolean => {
    setErrorMessage(null);

    if (!isMsisdnValid) {
      setErrorMessage(
        'Please enter a valid Safaricom phone number (e.g., 0797736534, 0112345678, or +254797736534).'
      );
      return false;
    }

    if (isNaN(parsedAmount) || parsedAmount < 1) {
      setErrorMessage('Minimum amount for Lipa Na M-Pesa is KES 1.');
      return false;
    }

    if (parsedAmount > 300000) {
      setErrorMessage('Maximum single transaction limit on Safaricom M-Pesa is KES 300,000.');
      return false;
    }

    return true;
  };

  // Trigger M-PESA STK Push API call
  const handleTriggerStkPush = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    // If checked, save this as the primary registered handset for all future STK pushes
    if (saveAsRegisteredPhone && phoneNumber.trim()) {
      setPrimaryMpesaPhone(phoneNumber.trim());
    }

    setIsLoading(true);
    setErrorMessage(null);
    setSuccessResponse(null);

    try {
      const payload: Record<string, unknown> = {
        phoneNumber: formattedPreviewMsisdn,
        amount: parsedAmount,
        accountReference: (accountReference.trim() || 'ApexVault').slice(0, 12),
        transactionDesc: 'ApexDeposit',
        transactionType,
      };

      if (customShortcode && (customShortcode !== '1411049' || customEnv === 'sandbox')) {
        payload.customShortcode = customShortcode.trim();
      }
      if (customPartyB.trim()) {
        payload.partyB = customPartyB.trim();
      }
      if (customCallbackUrl.trim()) {
        payload.customCallbackUrl = customCallbackUrl.trim();
      }
      if (customPasskey.trim()) {
        payload.customPasskey = customPasskey.trim();
      }
      if (customConsumerKey.trim()) {
        payload.customConsumerKey = customConsumerKey.trim();
      }
      if (customConsumerSecret.trim()) {
        payload.customConsumerSecret = customConsumerSecret.trim();
      }
      if (customEnv) {
        payload.customEnv = customEnv;
      }

      try {
        localStorage.removeItem('apex_mpesa_gateway_config');
        localStorage.setItem(
          'apex_mpesa_gateway_config_v2',
          JSON.stringify({
            transactionType,
            shortCode: customShortcode.trim() || '1411049',
            partyB: customPartyB.trim() || '1878889',
            env: customEnv,
          })
        );
      } catch {
        // ignore storage errors
      }

      const response = await fetch('/api/mpesa/stkpush', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data: StkPushResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to dispatch M-PESA STK Push.');
      }

      setSuccessResponse(data);
      if (!data.darajaApiExecuted && data.darajaError) {
        setErrorMessage(data.darajaError);
      }
      // Open the interactive prompt with initialStkData so it does NOT send a duplicate STK push
      setIsPromptOpen(true);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while triggering STK Push.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  // Complete deposit upon successful STK push PIN confirmation
  const handleStkPromptSuccess = async (
    pin: string,
    meta?: {
      referenceCode?: string;
      checkoutRequestId?: string;
      verifiedByDaraja?: boolean;
      isSimulated?: boolean;
    }
  ) => {
    try {
      const ref = meta?.referenceCode || successResponse?.referenceCode;
      const tx = await executeDeposit({
        accountId: targetAccount.id,
        channel: 'mpesa',
        methodDetail: `Safaricom M-Pesa (${phoneNumber})`,
        amount: parsedAmount,
        notes: `STK Push to ${accountReference}`,
        twoFactorMethod: 'pin',
        customRefCode: ref,
        checkoutRequestId: meta?.checkoutRequestId || successResponse?.checkoutRequestId,
        verifiedByDaraja: meta?.verifiedByDaraja,
        isSimulated: meta?.isSimulated,
      });

      try {
        confetti({
          particleCount: 75,
          spread: 70,
          origin: { y: 0.6 },
        });
      } catch {
        // no-op
      }

      setIsPromptOpen(false);
      if (onSuccessTx) {
        onSuccessTx(tx.id);
      }
    } catch (err: unknown) {
      setErrorMessage((err as Error).message || 'Failed to finalize deposit');
    }
  };

  const handleReset = () => {
    setPhoneNumber(primaryMpesaPhone || '+254797736534');
    setAmount('100');
    setAccountReference('ApexVault');
    setErrorMessage(null);
    setSuccessResponse(null);
  };

  return (
    <>
      <div
        className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden ${className}`}
      >
        {/* Form Header with Safaricom Brand Accent */}
        <div className="bg-[#008542] px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white text-[#008542] font-black text-sm flex items-center justify-center shadow-xs">
              M
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight uppercase">
                Lipa Na M-Pesa Online (STK Push)
              </h3>
              <p className="text-[11px] text-emerald-100 font-mono">
                {transactionType === 'CustomerBuyGoodsOnline'
                  ? `Till: ${customPartyB || '1878889'} · Store: ${customShortcode || '1411049'}`
                  : `Paybill: ${customShortcode || '1411049'}`} · Instant Push to Handset
              </p>
            </div>
          </div>

          <span className="text-[10px] font-mono font-bold bg-white/20 text-emerald-50 px-2.5 py-1 rounded-full uppercase tracking-wider">
            Live Push Active
          </span>
        </div>

        {/* Registered Handset Notice Banner */}
        <div className="bg-emerald-50/80 dark:bg-emerald-950/40 px-6 py-2.5 border-b border-emerald-100 dark:border-emerald-800/40 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
            </span>
            <span className="text-emerald-900 dark:text-emerald-200 font-semibold text-[11px]">
              Registered Handset:
            </span>
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
              {primaryMpesaPhone || phoneNumber}
            </span>
          </div>

          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
            Safaricom Direct
          </span>
        </div>

        {/* Form Body */}
        <form onSubmit={handleTriggerStkPush} className="p-6 space-y-5">
          {/* Destination Account Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Destination Vault Account
            </label>
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="w-full text-xs font-semibold py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {isBalanceUnlocked
                    ? `${acc.name} — Current Balance: ${formatCurrency(acc.balance, acc.currency)}`
                    : `${acc.name} (${acc.accountNumber}) — Balance PIN Protected`}
                </option>
              ))}
            </select>
          </div>

          {/* 1. Registered Phone Number Field */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="stk-phone-number"
                className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5"
              >
                <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Registered Safaricom Mobile Number</span>
              </label>
              <span className="text-[11px] text-slate-400 font-mono">
                07... / 01... / 254...
              </span>
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600 dark:text-emerald-400">
                <Smartphone className="w-4 h-4" />
              </div>
              <input
                id="stk-phone-number"
                type="tel"
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(e.target.value);
                  setErrorMessage(null);
                }}
                placeholder="07XXXXXXXX, 01XXXXXXXX, or +2547XXXXXXXX"
                required
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
              />
            </div>

            <div className="flex items-center justify-between text-[11px] pt-0.5">
              <span className="text-slate-500 dark:text-slate-400">
                Daraja MSISDN:{' '}
                <strong className={`font-mono ${isMsisdnValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                  {formattedPreviewMsisdn || '—'}
                </strong>
              </span>
              <span className={`font-semibold ${isMsisdnValid ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {isMsisdnValid ? 'Valid Safaricom format' : 'Enter 10-digit 07/01 number'}
              </span>
            </div>

            {/* Save as default registered phone checkbox */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="save-registered-check"
                checked={saveAsRegisteredPhone}
                onChange={(e) => setSaveAsRegisteredPhone(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
              />
              <label
                htmlFor="save-registered-check"
                className="text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer"
              >
                Save as my registered M-Pesa number for all future deposits
              </label>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              The STK Push prompt will be dispatched directly to this physical phone screen.
            </p>
          </div>

          {/* 2. Amount Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="stk-amount"
                className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider"
              >
                Deposit Amount (KES)
              </label>
              <span className="text-[11px] text-slate-400 font-mono">
                Min: KES 1 · Max: KES 300,000
              </span>
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 font-bold text-sm">
                KES
              </div>
              <input
                id="stk-amount"
                type="number"
                min="1"
                max="300000"
                step="any"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setErrorMessage(null);
                }}
                placeholder="100"
                required
                className="w-full pl-14 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums text-lg font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500 transition-all"
              />
            </div>

            {/* Quick Amount Preset Chips */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[1, 10, 50, 100, 500, 1000, 5000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setAmount(preset.toString());
                    setErrorMessage(null);
                  }}
                  className={`py-1 px-2.5 text-xs font-mono rounded-lg border transition-all cursor-pointer ${
                    amount === preset.toString()
                      ? 'bg-[#008542] text-white border-transparent font-bold shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                  }`}
                >
                  KES {preset.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Account Reference (Optional / default ApexVault) */}
          <div className="space-y-1">
            <label
              htmlFor="stk-account-ref"
              className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider"
            >
              Account Reference / Paybill Memo
            </label>
            <input
              id="stk-account-ref"
              type="text"
              value={accountReference}
              onChange={(e) => setAccountReference(e.target.value)}
              placeholder="ApexVault"
              className="w-full text-xs py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
            />
          </div>

          {/* Optional: Advanced Paybill / Credentials configuration toggle */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvancedCredentials(!showAdvancedCredentials)}
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 flex items-center gap-1 cursor-pointer font-medium"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Safaricom Paybill / Shortcode Settings</span>
              {showAdvancedCredentials ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            {showAdvancedCredentials && (
              <div className="mt-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-3 animate-fade-in">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Business Shortcode (Paybill/Till)
                    </label>
                    <input
                      type="text"
                      value={customShortcode}
                      onChange={(e) => setCustomShortcode(e.target.value)}
                      placeholder="1411049 or 174379"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Environment
                    </label>
                    <select
                      value={customEnv}
                      onChange={(e) => {
                        const nextEnv = e.target.value as 'production' | 'sandbox';
                        setCustomEnv(nextEnv);
                        if (nextEnv === 'sandbox' && customShortcode === '1411049') {
                          setCustomShortcode('174379');
                        } else if (nextEnv === 'production' && customShortcode === '174379') {
                          setCustomShortcode('1411049');
                        }
                      }}
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    >
                      <option value="production">Production (api.safaricom.co.ke)</option>
                      <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Payment Channel Type
                    </label>
                    <select
                      value={transactionType}
                      onChange={(e) =>
                        setTransactionType(
                          e.target.value as 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'
                        )
                      }
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    >
                      <option value="CustomerPayBillOnline">Paybill (CustomerPayBillOnline)</option>
                      <option value="CustomerBuyGoodsOnline">Buy Goods Till (CustomerBuyGoodsOnline)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Till / PartyB (Optional)
                    </label>
                    <input
                      type="text"
                      value={customPartyB}
                      onChange={(e) => setCustomPartyB(e.target.value)}
                      placeholder="Same as Shortcode unless Till differs"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Consumer Key (Optional)
                    </label>
                    <input
                      type="text"
                      value={customConsumerKey}
                      onChange={(e) => setCustomConsumerKey(e.target.value)}
                      placeholder="Leave blank for server default"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Consumer Secret (Optional)
                    </label>
                    <input
                      type="password"
                      value={customConsumerSecret}
                      onChange={(e) => setCustomConsumerSecret(e.target.value)}
                      placeholder="Leave blank for server default"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Custom Passkey (Optional)
                    </label>
                    <input
                      type="password"
                      value={customPasskey}
                      onChange={(e) => setCustomPasskey(e.target.value)}
                      placeholder="Leave blank for live passkey"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Public Callback URL (Optional)
                    </label>
                    <input
                      type="url"
                      value={customCallbackUrl}
                      onChange={(e) => setCustomCallbackUrl(e.target.value)}
                      placeholder="https://your-domain.com/api/payments/daraja-ipn"
                      className="w-full text-xs py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Error Message Display */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5 animate-shake">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <span className="font-bold">Error Dispatching Push:</span> {errorMessage}
              </div>
            </div>
          )}

          {/* Success Response Banner (when API call succeeds) */}
          {successResponse && successResponse.darajaApiExecuted !== false && (
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 space-y-2 animate-fade-in">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="flex-1 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-white text-sm">
                    STK Push Dispatched to Handset!
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 text-xs">
                    {successResponse.customerMessage}
                  </p>
                  <div className="flex flex-wrap gap-2 text-[10px] font-mono text-emerald-800 dark:text-emerald-300 pt-1">
                    {successResponse.referenceCode && (
                      <span className="bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-md">
                        Ref: {successResponse.referenceCode}
                      </span>
                    )}
                    {successResponse.checkoutRequestId && (
                      <span className="bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-md">
                        Checkout ID: {successResponse.checkoutRequestId}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  Ready to confirm PIN:
                </span>
                <button
                  type="button"
                  onClick={() => setIsPromptOpen(true)}
                  className="text-xs font-bold text-[#008542] dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>Open Interactive Prompt</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Form Actions */}
          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              disabled={isLoading}
              className="py-2.5 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="submit"
              disabled={isLoading || parsedAmount < 1}
              className="flex-1 py-3 px-5 text-xs font-bold text-white bg-[#008542] hover:bg-[#007038] rounded-xl transition-all shadow-sm disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer active:scale-98"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Sending STK Prompt to Handset...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send STK Push to {phoneNumber || 'Handset'}</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Footer Note */}
        <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>256-Bit TLS Secured via Safaricom Daraja</span>
          </span>
          <span className="font-mono text-[10px]">
            {transactionType === 'CustomerBuyGoodsOnline'
              ? `Till: ${customPartyB || '1878889'} (Store ${customShortcode || '1411049'})`
              : `Shortcode: ${customShortcode || '1411049'}`}
          </span>
        </div>
      </div>

      {/* Interactive STK Push SIM Toolkit Prompt Modal */}
      <MpesaStkPushPrompt
        isOpen={isPromptOpen}
        onClose={() => setIsPromptOpen(false)}
        onSuccess={handleStkPromptSuccess}
        amount={parsedAmount}
        phone={formattedPreviewMsisdn || phoneNumber}
        accountName={targetAccount.name}
        initialStkData={successResponse}
        stkOptions={{
          accountReference: (accountReference.trim() || 'ApexVault').slice(0, 12),
          transactionDesc: 'ApexDeposit',
          transactionType,
          partyB: customPartyB.trim() || undefined,
          customCallbackUrl: customCallbackUrl.trim() || undefined,
          customShortcode:
            customShortcode && (customShortcode !== '1411049' || customEnv === 'sandbox')
              ? customShortcode.trim()
              : undefined,
          customPasskey: customPasskey.trim() || undefined,
          customConsumerKey: customConsumerKey.trim() || undefined,
          customConsumerSecret: customConsumerSecret.trim() || undefined,
          customEnv,
        }}
      />
    </>
  );
};
