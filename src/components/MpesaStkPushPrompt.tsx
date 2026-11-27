import React, { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  CheckCircle2,
  AlertCircle,
  X,
  RotateCcw,
  ArrowRight,
  Sparkles,
  Delete,
  Wifi,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { formatCurrency } from '../utils/formatters';

export interface StkPushInitialData {
  success?: boolean;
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
}

export interface StkPushOptions {
  accountReference?: string;
  transactionDesc?: string;
  transactionType?: 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline';
  partyB?: string;
  customCallbackUrl?: string;
  customShortcode?: string;
  customPasskey?: string;
  customConsumerKey?: string;
  customConsumerSecret?: string;
  customEnv?: 'production' | 'sandbox';
}

interface MpesaStkPushPromptProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (
    pin: string,
    apiResponse?: {
      referenceCode?: string;
      checkoutRequestId?: string;
      verifiedByDaraja?: boolean;
      isSimulated?: boolean;
    }
  ) => void;
  amount: number;
  phone: string;
  accountName: string;
  initialStkData?: StkPushInitialData | null;
  stkOptions?: StkPushOptions;
}

type StkStatus = 'dispatching' | 'prompt_active' | 'confirm_receipt' | 'verifying' | 'success' | 'failed';

function getDarajaFailureHint(code?: string): string | null {
  switch (code) {
    case '1037':
      return 'Safaricom could not reach your phone (DS Timeout 1037). Ensure your Safaricom SIM has cellular signal, close any open *334#/M-Pesa menu, or update your SIM Toolkit.';
    case '1032':
      return 'The STK Push prompt was cancelled on the mobile phone (Code 1032).';
    case '1025':
      return 'Safaricom gateway error while sending push (Code 1025). Wait 10 seconds and click Resend Push.';
    case '9999':
      return 'Safaricom M-Pesa Core returned Code 9999 (Error occurred while sending push request). Exit any open *334#/M-Pesa menu on your phone, wait 15 seconds, and retry—or configure a Buy Goods Till (PartyB) / alternate active Paybill credentials below.';
    case '2029':
      return 'Safaricom rejected Paybill STK on shortcode 1411049 (Code 2029: Unresolved Reason Type). Enter your Buy Goods Till Number (PartyB) below with Buy Goods Till selected, or enter active Paybill/Sandbox Daraja credentials.';
    case '2002':
      return 'Store Number and Agent/Till Number mismatch (Code 2002). Check whether your Shortcode requires Paybill or a separate Till Number (PartyB).';
    case '11':
      return 'Invalid or unregistered M-Pesa subscriber number (DebitParty Code 11). Verify the 2547XXXXXXXX / 2541XXXXXXXX number is active on M-Pesa.';
    case '1':
      return 'Insufficient M-Pesa balance on the mobile handset (Code 1).';
    case '2001':
      return 'Incorrect M-Pesa PIN entered on handset (Code 2001).';
    case '1019':
      return 'Transaction expired before PIN entry (Code 1019). Click Resend Push to try again.';
    default:
      return null;
  }
}

export const MpesaStkPushPrompt: React.FC<MpesaStkPushPromptProps> = ({
  isOpen,
  onClose,
  onSuccess,
  amount,
  phone,
  accountName,
  initialStkData,
  stkOptions,
}) => {
  const [pin, setPin] = useState('');
  const [status, setStatus] = useState<StkStatus>('dispatching');
  const [checkoutId, setCheckoutId] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [activeShortcode, setActiveShortcode] = useState(stkOptions?.customShortcode || '1411049');
  const [activePartyB, setActivePartyB] = useState(stkOptions?.partyB || '1878889');
  const [activeTxType, setActiveTxType] = useState(
    stkOptions?.transactionType || 'CustomerBuyGoodsOnline'
  );
  const [formattedPhoneDisplay, setFormattedPhoneDisplay] = useState(phone);
  const [darajaMessage, setDarajaMessage] = useState('');
  const [isDarajaLive, setIsDarajaLive] = useState(false);
  const [callbackAuthGated, setCallbackAuthGated] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [timer, setTimer] = useState(90);
  const [lastQueryStatus, setLastQueryStatus] = useState<string>('');
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [showSimulator, setShowSimulator] = useState(false);
  const [lastFailedCode, setLastFailedCode] = useState<string>('');
  const [overrideTxType, setOverrideTxType] = useState<'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'>(
    stkOptions?.transactionType || 'CustomerBuyGoodsOnline'
  );
  const [overrideEnv, setOverrideEnv] = useState<'production' | 'sandbox'>(
    stkOptions?.customEnv || 'production'
  );
  const [overrideShortcode, setOverrideShortcode] = useState(stkOptions?.customShortcode || '1411049');
  const [overridePartyB, setOverridePartyB] = useState(stkOptions?.partyB || '1878889');
  const [overridePasskey, setOverridePasskey] = useState(stkOptions?.customPasskey || '');
  const [overrideConsumerKey, setOverrideConsumerKey] = useState(stkOptions?.customConsumerKey || '');
  const [overrideConsumerSecret, setOverrideConsumerSecret] = useState(
    stkOptions?.customConsumerSecret || ''
  );
  const [showGatewayFixPanel, setShowGatewayFixPanel] = useState(false);
  const [mobileReceiptInput, setMobileReceiptInput] = useState('');
  const [confirmedCheckoutId, setConfirmedCheckoutId] = useState('');

  const inputRef = useRef<HTMLInputElement>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasCompletedRef = useRef(false);
  const dispatchedOpenRef = useRef(false);
  const isDispatchingRef = useRef(false);
  const activeQueryConfigRef = useRef<{
    customShortcode?: string;
    customPasskey?: string;
    customConsumerKey?: string;
    customConsumerSecret?: string;
    customEnv?: 'production' | 'sandbox';
  }>({
    customShortcode: stkOptions?.customShortcode,
    customPasskey: stkOptions?.customPasskey,
    customConsumerKey: stkOptions?.customConsumerKey,
    customConsumerSecret: stkOptions?.customConsumerSecret,
    customEnv: stkOptions?.customEnv || 'production',
  });

  // Dispatch strictly once per modal open session (or apply pre-fetched initialStkData)
  useEffect(() => {
    if (isOpen) {
      if (!dispatchedOpenRef.current) {
        dispatchedOpenRef.current = true;
        hasCompletedRef.current = false;
        setPin('');
        setErrorMessage('');
        setLastQueryStatus('');
        setLastFailedCode('');
        setTimer(90);
        setFormattedPhoneDisplay(phone);
        setOverrideTxType(stkOptions?.transactionType || 'CustomerBuyGoodsOnline');
        setOverrideEnv(stkOptions?.customEnv || 'production');
        setOverrideShortcode(stkOptions?.customShortcode || '1411049');
        setOverridePartyB(stkOptions?.partyB || '1878889');
        setActiveShortcode(stkOptions?.customShortcode || '1411049');
        setActivePartyB(stkOptions?.partyB || '1878889');
        setActiveTxType(stkOptions?.transactionType || 'CustomerBuyGoodsOnline');
        setOverridePasskey(stkOptions?.customPasskey || '');
        setOverrideConsumerKey(stkOptions?.customConsumerKey || '');
        setOverrideConsumerSecret(stkOptions?.customConsumerSecret || '');
        setShowGatewayFixPanel(false);
        setMobileReceiptInput('');
        setConfirmedCheckoutId('');
        activeQueryConfigRef.current = {
          customShortcode: stkOptions?.customShortcode,
          customPasskey: stkOptions?.customPasskey,
          customConsumerKey: stkOptions?.customConsumerKey,
          customConsumerSecret: stkOptions?.customConsumerSecret,
          customEnv: stkOptions?.customEnv || 'production',
        };

        if (initialStkData) {
          applyStkResponse(initialStkData);
        } else {
          setStatus('dispatching');
          dispatchStkPush();
        }
      }
    } else {
      dispatchedOpenRef.current = false;
      isDispatchingRef.current = false;
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    }

    return () => {
      if (!isOpen && pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, [isOpen]);

  // Countdown timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isOpen && timer > 0 && status === 'prompt_active') {
      interval = setInterval(() => {
        setTimer((t) => (t <= 1 ? 0 : t - 1));
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isOpen, timer, status]);

  // Auto focus simulator input when opened
  useEffect(() => {
    if (status === 'prompt_active' && showSimulator) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [status, showSimulator]);

  if (!isOpen) return null;

  const applyStkResponse = (data: StkPushInitialData) => {
    if (data.checkoutRequestId) setCheckoutId(data.checkoutRequestId);
    if (data.referenceCode) setReferenceCode(data.referenceCode);
    if (data.shortCode) setActiveShortcode(data.shortCode);
    if (data.partyB) setActivePartyB(data.partyB);
    if (data.transactionType) setActiveTxType(data.transactionType);
    if (data.phone) setFormattedPhoneDisplay(data.phone);
    setCallbackAuthGated(Boolean(data.callbackAuthGated));

    const liveAccepted = Boolean(data.darajaApiExecuted);
    setIsDarajaLive(liveAccepted);

    if (liveAccepted) {
      setDarajaMessage(
        data.customerMessage ||
          `Safaricom accepted the request! Check your phone (${data.phone || phone}) screen now and enter your M-Pesa PIN.`
      );
      setErrorMessage('');
      setShowSimulator(false);
      setStatus('prompt_active');
      startQueryPolling(data.checkoutRequestId);
    } else {
      const reason =
        data.darajaError ||
        data.customerMessage ||
        'Safaricom Daraja did not confirm live handset delivery.';
      setDarajaMessage(reason);
      setErrorMessage(`Safaricom Gateway Notice: ${reason}`);
      setShowSimulator(true);
      setStatus('prompt_active');
    }
  };

  const dispatchStkPush = async () => {
    if (isDispatchingRef.current) return;
    isDispatchingRef.current = true;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);

    hasCompletedRef.current = false;
    setStatus('dispatching');
    setErrorMessage('');
    setLastQueryStatus('');
    setLastFailedCode('');
    setTimer(90);
    setDarajaMessage(`Sending Lipa Na M-Pesa Online STK Push to ${phone}...`);

    try {
      const chosenShortcode = overrideShortcode.trim();
      const chosenPasskey = overridePasskey.trim();
      const chosenPartyB = overridePartyB.trim();
      const chosenConsumerKey = overrideConsumerKey.trim();
      const chosenConsumerSecret = overrideConsumerSecret.trim();
      const payload: Record<string, unknown> = {
        phoneNumber: phone.trim(),
        amount,
        accountReference: stkOptions?.accountReference || 'ApexVault',
        transactionDesc: stkOptions?.transactionDesc || 'ApexDeposit',
        transactionType: overrideTxType,
        customEnv: overrideEnv,
      };

      if (chosenPartyB) payload.partyB = chosenPartyB;
      if (stkOptions?.customCallbackUrl) payload.customCallbackUrl = stkOptions.customCallbackUrl;
      const effectiveShortcode =
        chosenShortcode && (chosenShortcode !== '1411049' || overrideEnv === 'sandbox')
          ? chosenShortcode
          : undefined;
      if (effectiveShortcode) {
        payload.customShortcode = effectiveShortcode;
      }
      if (chosenPasskey) payload.customPasskey = chosenPasskey;
      if (chosenConsumerKey) payload.customConsumerKey = chosenConsumerKey;
      if (chosenConsumerSecret) payload.customConsumerSecret = chosenConsumerSecret;

      try {
        localStorage.removeItem('apex_mpesa_gateway_config');
        localStorage.setItem(
          'apex_mpesa_gateway_config_v2',
          JSON.stringify({
            transactionType: overrideTxType,
            shortCode: chosenShortcode || '1411049',
            partyB: chosenPartyB || '1878889',
            env: overrideEnv,
          })
        );
      } catch {
        // ignore storage errors
      }

      activeQueryConfigRef.current = {
        customShortcode: effectiveShortcode,
        customPasskey: chosenPasskey || undefined,
        customConsumerKey: chosenConsumerKey || undefined,
        customConsumerSecret: chosenConsumerSecret || undefined,
        customEnv: overrideEnv,
      };

      const res = await fetch('/api/mpesa/stkpush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok && data.error) {
        setErrorMessage(data.error);
        setDarajaMessage(data.error);
        setIsDarajaLive(false);
        setShowGatewayFixPanel(true);
        setStatus('failed');
        return;
      }

      applyStkResponse(data);
    } catch {
      const fallbackRef = 'MP-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      setReferenceCode(fallbackRef);
      setIsDarajaLive(false);
      setShowSimulator(true);
      setShowGatewayFixPanel(true);
      setErrorMessage('Network error reaching backend STK gateway. Check server connection or retry.');
      setDarajaMessage(`Could not reach backend STK Push endpoint for ${phone}.`);
      setStatus('prompt_active');
    } finally {
      isDispatchingRef.current = false;
    }
  };

  const completeTransaction = (
    usedPin: string,
    receiptOverride?: string,
    cIdOverride?: string,
    options?: { verifiedByDaraja?: boolean; isSimulated?: boolean }
  ) => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;

    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);

    const finalRef = receiptOverride || referenceCode || `MP-${Date.now().toString().slice(-6)}`;
    if (receiptOverride) setReferenceCode(receiptOverride);

    setStatus('success');
    try {
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.5 },
      });
    } catch {
      // no-op
    }

    setTimeout(() => {
      onSuccess(usedPin, {
        referenceCode: finalRef,
        checkoutRequestId: cIdOverride || checkoutId,
        verifiedByDaraja: Boolean(options?.verifiedByDaraja),
        isSimulated: Boolean(options?.isSimulated),
      });
    }, 900);
  };

  const queryStatusOnce = async (cId: string) => {
    if (!cId || hasCompletedRef.current) return;
    setIsCheckingStatus(true);
    try {
      const qCfg = activeQueryConfigRef.current;
      const queryRes = await fetch('/api/mpesa/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkoutRequestId: cId,
          customShortcode: qCfg.customShortcode,
          customPasskey: qCfg.customPasskey,
          customConsumerKey: qCfg.customConsumerKey,
          customConsumerSecret: qCfg.customConsumerSecret,
          customEnv: qCfg.customEnv,
        }),
      });

      if (queryRes.ok) {
        const qData = await queryRes.json();
        const codeLabel = qData.resultCode ? `Code ${qData.resultCode}` : qData.status;
        setLastQueryStatus(
          `[${new Date().toLocaleTimeString()}] ${codeLabel}: ${qData.resultDesc || qData.status}`
        );

        if (qData.status === 'completed' && qData.resultCode === '0') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          if (qData.mpesaReceiptNumber) {
            completeTransaction('handset', qData.mpesaReceiptNumber, cId, {
              verifiedByDaraja: true,
              isSimulated: false,
            });
          } else {
            setConfirmedCheckoutId(cId);
            setShowSimulator(false);
            setErrorMessage('');
            setDarajaMessage(
              'Safaricom confirmed payment on your phone! Enter the M-Pesa Transaction Code from your SMS so your vault receipt matches your mobile.'
            );
            setStatus('confirm_receipt');
          }
        } else if (qData.status === 'failed') {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          const codeStr = String(qData.resultCode || '');
          setLastFailedCode(codeStr);
          if (codeStr === '2029' && overrideTxType === 'CustomerPayBillOnline') {
            setOverrideTxType('CustomerBuyGoodsOnline');
          }
          if (['2029', '2002', '9999', '1025'].includes(codeStr)) {
            setShowGatewayFixPanel(true);
          }
          setDarajaMessage(
            `Safaricom rejected transaction (Code ${codeStr}): ${qData.resultDesc || 'Transaction did not complete.'}`
          );
          const hint = getDarajaFailureHint(codeStr) || qData.hint;
          setErrorMessage(
            hint ||
              `Safaricom Result (${codeStr}): ${qData.resultDesc || 'Transaction failed on handset.'}`
          );
          setStatus('failed');
        }
      }
    } catch {
      setLastQueryStatus(`[${new Date().toLocaleTimeString()}] Query retry queued...`);
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const startQueryPolling = (cId?: string) => {
    if (!cId) return;
    if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);

    let attempts = 0;
    pollIntervalRef.current = setInterval(async () => {
      attempts++;
      if (attempts > 30 || hasCompletedRef.current) {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        return;
      }
      await queryStatusOnce(cId);
    }, 3500);
  };

  const handleKeypadPress = (val: string) => {
    if (status === 'verifying' || status === 'success') return;
    if (pin.length < 4) {
      const nextPin = pin + val;
      setPin(nextPin);
      if (nextPin.length === 4) {
        handleAuthorizePayment(nextPin);
      }
    }
  };

  const handleKeypadBackspace = () => {
    if (status === 'verifying' || status === 'success') return;
    setPin((prev) => prev.slice(0, -1));
  };

  const handleAuthorizePayment = (pinToSubmit = pin) => {
    const finalPin = pinToSubmit || '1234';
    setStatus('verifying');
    setErrorMessage('');

    setTimeout(() => {
      completeTransaction(finalPin, undefined, undefined, {
        verifiedByDaraja: false,
        isSimulated: true,
      });
    }, 750);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-emerald-500/60 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto transition-all max-h-[92vh]">
        {/* Safaricom Branding Header */}
        <div className="bg-[#008542] px-5 py-4 flex items-center justify-between text-white shrink-0 shadow-md">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white flex items-center justify-center text-[#008542] font-black text-sm shadow-sm">
              M
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black tracking-widest uppercase">SAFARICOM M-PESA</span>
                {isDarajaLive && (
                  <span className="text-[9px] bg-white/25 text-white font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1">
                    <Wifi className="w-2.5 h-2.5" />
                    LIVE
                  </span>
                )}
              </div>
              <div className="text-[10px] text-emerald-100 font-mono">
                {activeTxType === 'CustomerBuyGoodsOnline'
                  ? `Buy Goods Till ${activePartyB || '1878889'} · Store ${activeShortcode}`
                  : `Paybill · ${activeShortcode}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white bg-black/20 hover:bg-black/35 rounded-xl transition-colors cursor-pointer"
            title="Cancel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* Target Amount & Account Summary */}
          <div className="bg-emerald-50/60 dark:bg-emerald-950/30 rounded-2xl p-4 border border-emerald-200/70 dark:border-emerald-800/50 text-center space-y-1">
            <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">
              Deposit to {accountName}
            </div>
            <div className="text-3xl font-extrabold font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatCurrency(amount, 'KES')}
            </div>
            <div className="text-xs font-mono text-slate-700 dark:text-slate-300 font-medium pt-0.5">
              Target Safaricom MSISDN:{' '}
              <span className="font-bold text-emerald-800 dark:text-emerald-300">
                {formattedPhoneDisplay}
              </span>
            </div>
          </div>

          {/* Live Safaricom Status Tracker */}
          <div className="bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3.5 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {status === 'dispatching' && (
                  <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                )}
                {status === 'prompt_active' && (
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-600"></span>
                  </span>
                )}
                {status === 'confirm_receipt' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                {status === 'verifying' && (
                  <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                )}
                {status === 'success' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
                {status === 'failed' && (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                )}
                <span className="font-bold text-slate-900 dark:text-white text-xs">
                  {status === 'dispatching' && 'Connecting to Safaricom Daraja...'}
                  {status === 'prompt_active' &&
                    (isDarajaLive
                      ? 'Waiting for PIN on Your Phone...'
                      : 'STK Push Gateway Notice')}
                  {status === 'confirm_receipt' && 'Payment Confirmed! Match Mobile M-Pesa Code'}
                  {status === 'verifying' && 'Verifying M-Pesa Authorization...'}
                  {status === 'success' && 'Deposit Authorized Successfully!'}
                  {status === 'failed' && 'STK Push Not Completed'}
                </span>
              </div>

              {status === 'prompt_active' && (
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded-full">
                  {timer}s
                </span>
              )}
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
              {darajaMessage}
            </p>

            {lastQueryStatus && (
              <div className="text-[10px] font-mono bg-white dark:bg-slate-900/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 break-words">
                {lastQueryStatus}
              </div>
            )}

            {(referenceCode || checkoutId) && (
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-slate-200 dark:border-slate-700/60">
                <span>Ref: {referenceCode || '—'}</span>
                {checkoutId && <span className="truncate max-w-[200px]">ID: {checkoutId}</span>}
              </div>
            )}

            {isDarajaLive && checkoutId && status !== 'success' && (
              <div className="pt-1 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => queryStatusOnce(checkoutId)}
                  disabled={isCheckingStatus}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${isCheckingStatus ? 'animate-spin' : ''}`} />
                  <span>{isCheckingStatus ? 'Checking Safaricom...' : 'Check Safaricom Status Now'}</span>
                </button>
                {callbackAuthGated && (
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                    Live Query Sync
                  </span>
                )}
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{errorMessage}</span>
              </div>
              {status === 'failed' && !showGatewayFixPanel && (
                <button
                  type="button"
                  onClick={() => setShowGatewayFixPanel(true)}
                  className="text-[11px] font-bold text-rose-800 dark:text-rose-200 underline cursor-pointer"
                >
                  Configure Shortcode / Till (PartyB) &amp; Gateway Credentials
                </button>
              )}
            </div>
          )}

          {/* Inline Shortcode / Till (PartyB) & Gateway Fix Panel when 2029, 2002, 9999, 1025, or gateway rejection occurs */}
          {(showGatewayFixPanel || (!isDarajaLive && status === 'prompt_active')) && (
            <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/70 space-y-2.5 text-xs">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Fix Shortcode / Till (PartyB) &amp; Gateway Credentials
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                {lastFailedCode === '9999' || lastFailedCode === '1025'
                  ? 'Make sure any open USSD (*334#) or M-Pesa menu on your handset is closed, or configure your Buy Goods Till (PartyB) / alternate Daraja Paybill credentials and retry:'
                  : <>If <strong>{overrideShortcode || '1411049'}</strong> is a Buy Goods Store/HO number, select <strong>Buy Goods Till</strong> and enter your separate Till Number (<code>PartyB</code>), or provide active Daraja Paybill / Sandbox credentials below:</>}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Daraja Environment
                  </label>
                  <select
                    value={overrideEnv}
                    onChange={(e) => {
                      const nextEnv = e.target.value as 'production' | 'sandbox';
                      setOverrideEnv(nextEnv);
                      if (nextEnv === 'sandbox' && overrideShortcode === '1411049') {
                        setOverrideShortcode('174379');
                      } else if (nextEnv === 'production' && overrideShortcode === '174379') {
                        setOverrideShortcode('1411049');
                      }
                    }}
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  >
                    <option value="production">Production (api.safaricom.co.ke)</option>
                    <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Channel Type
                  </label>
                  <select
                    value={overrideTxType}
                    onChange={(e) =>
                      setOverrideTxType(
                        e.target.value as 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'
                      )
                    }
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                  >
                    <option value="CustomerBuyGoodsOnline">Buy Goods Till (CustomerBuyGoodsOnline)</option>
                    <option value="CustomerPayBillOnline">Paybill (CustomerPayBillOnline)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Business / Store Shortcode
                  </label>
                  <input
                    type="text"
                    value={overrideShortcode}
                    onChange={(e) => setOverrideShortcode(e.target.value)}
                    placeholder={overrideEnv === 'sandbox' ? '174379' : '1411049'}
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Till Number (PartyB)
                  </label>
                  <input
                    type="text"
                    value={overridePartyB}
                    onChange={(e) => setOverridePartyB(e.target.value)}
                    placeholder="Enter Till number if different"
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Consumer Key (Optional)
                  </label>
                  <input
                    type="text"
                    value={overrideConsumerKey}
                    onChange={(e) => setOverrideConsumerKey(e.target.value)}
                    placeholder="Leave blank for server default"
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Consumer Secret (Optional)
                  </label>
                  <input
                    type="password"
                    value={overrideConsumerSecret}
                    onChange={(e) => setOverrideConsumerSecret(e.target.value)}
                    placeholder="Leave blank for server default"
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Passkey (Optional)
                  </label>
                  <input
                    type="password"
                    value={overridePasskey}
                    onChange={(e) => setOverridePasskey(e.target.value)}
                    placeholder="Leave blank for server default passkey"
                    className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={dispatchStkPush}
                className="w-full py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry STK Push with Updated Settings</span>
              </button>
            </div>
          )}

          {/* Physical Handset Tips when Live */}
          {isDarajaLive && status === 'prompt_active' && (
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-bold">Not seeing the prompt on {formattedPhoneDisplay}?</div>
              <ul className="list-disc pl-4 space-y-0.5 text-amber-800 dark:text-amber-300">
                <li>Unlock your phone screen and exit any open *334# or M-Pesa menu.</li>
                <li>Confirm your Safaricom SIM has active cellular signal (not airplane mode).</li>
                <li>If using a Buy Goods Till instead of Paybill, switch Channel Type in settings.</li>
              </ul>
            </div>
          )}

          {/* Mobile Transaction Code Confirmation Panel when STK confirmed via Query */}
          {status === 'confirm_receipt' && (
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-700 space-y-3">
              <div>
                <label className="block text-xs font-bold text-emerald-900 dark:text-emerald-200 mb-1">
                  Enter Mobile M-Pesa Transaction Code (from SMS)
                </label>
                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-snug mb-2">
                  Check the M-Pesa confirmation SMS on your phone (e.g. <span className="font-mono font-bold">UKD7X9A2BC</span>) and enter it below so your vault ledger &amp; bank transfers share the exact same Transaction Code.
                </p>
                <input
                  type="text"
                  value={mobileReceiptInput}
                  onChange={(e) =>
                    setMobileReceiptInput(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                  }
                  placeholder="e.g. UKD7X9A2BC"
                  maxLength={20}
                  autoFocus
                  className="w-full py-2.5 px-3 rounded-xl border border-emerald-400 dark:border-emerald-600 bg-white dark:bg-slate-900 font-mono text-sm font-bold tracking-wider uppercase text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() =>
                    completeTransaction(
                      'handset',
                      mobileReceiptInput.trim() || undefined,
                      confirmedCheckoutId || checkoutId,
                      { verifiedByDaraja: true, isSimulated: false }
                    )
                  }
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#008542] hover:bg-[#007038] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>
                    {mobileReceiptInput.trim()
                      ? `Confirm with Code ${mobileReceiptInput.trim()}`
                      : `Use Generated Ref (${referenceCode})`}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Collapsible Handset PIN / Test Simulator */}
          {status !== 'success' && status !== 'confirm_receipt' && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSimulator((prev) => !prev)}
                className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                  <span>On-Screen Test Simulator (Demo Credit Only)</span>
                </span>
                {showSimulator ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              {showSimulator && (
                <div className="p-4 bg-emerald-50/20 dark:bg-emerald-950/20 space-y-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Simulate 4-digit approval in app:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPin('1234');
                        handleAuthorizePayment('1234');
                      }}
                      className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Auto-fill PIN (1234)</span>
                    </button>
                  </div>

                  {/* 4-Box PIN Display & Hidden Input */}
                  <div className="relative flex justify-center py-1">
                    <input
                      ref={inputRef}
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={pin}
                      onChange={(e) => {
                        const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setPin(clean);
                        if (clean.length === 4) {
                          handleAuthorizePayment(clean);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleAuthorizePayment(pin || '1234');
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />

                    <div className="flex gap-3">
                      {[0, 1, 2, 3].map((idx) => {
                        const char = pin[idx];
                        const isFilled = Boolean(char);
                        const isCurrent = pin.length === idx;
                        return (
                          <div
                            key={idx}
                            className={`w-11 h-12 rounded-xl flex items-center justify-center font-mono text-xl font-bold border-2 transition-all ${
                              isFilled
                                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 scale-105'
                                : isCurrent
                                ? 'border-emerald-500 bg-white dark:bg-slate-800 ring-2 ring-emerald-500/20'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isFilled ? '•' : ''}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* On-Screen Numeric Keypad */}
                  <div className="grid grid-cols-3 gap-2 pt-1 max-w-[280px] mx-auto">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() => handleKeypadPress(digit)}
                        disabled={status === 'verifying'}
                        className="py-2 text-base font-semibold font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPin('')}
                      disabled={status === 'verifying'}
                      className="py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => handleKeypadPress('0')}
                      disabled={status === 'verifying'}
                      className="py-2 text-base font-semibold font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={handleKeypadBackspace}
                      disabled={status === 'verifying'}
                      className="py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <Delete className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Success State Visual Feedback */}
          {status === 'success' && (
            <div className="py-6 text-center space-y-3 animate-scale-in">
              <div className="w-16 h-16 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-10 h-10 animate-bounce-short" />
              </div>
              <div>
                <h4 className="text-lg font-bold text-slate-900 dark:text-white">
                  M-Pesa STK Push Confirmed!
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Credited {formatCurrency(amount, 'KES')} instantly to {accountName}.
                </p>
                <div className="inline-block mt-2 font-mono text-xs font-bold px-3 py-1 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-300">
                  Receipt: {referenceCode}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Action Buttons Footer */}
        {status !== 'success' && (
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={dispatchStkPush}
              disabled={status === 'dispatching' || status === 'verifying'}
              className="py-2.5 px-3 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resend Push</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-600 transition-colors cursor-pointer"
              >
                Cancel
              </button>

              {showSimulator && (
                <button
                  type="button"
                  onClick={() => handleAuthorizePayment(pin || '1234')}
                  disabled={status === 'verifying'}
                  className="py-2.5 px-5 text-xs font-bold text-white bg-[#008542] hover:bg-[#007038] rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-60 active:scale-95"
                >
                  {status === 'verifying' ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Simulate Credit</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
