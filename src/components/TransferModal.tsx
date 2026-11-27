import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ArrowRight,
  ArrowLeftRight,
  AlertCircle,
  ShieldCheck,
  Building2,
  Hash,
  CheckCircle2,
  Settings,
  ChevronDown,
  ChevronUp,
  Info,
  Store,
  Wallet,
  Globe,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { formatCurrency } from '../utils/formatters';
import { TwoFactorModal } from './TwoFactorModal';

interface TransferModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessTx?: (txId: string) => void;
}

type TransferMode = 'till' | 'bank' | 'paypal' | 'internal';

export const TransferModal: React.FC<TransferModalProps> = ({ isOpen, onClose, onSuccessTx }) => {
  const {
    accounts,
    registeredBanks,
    registeredWallets,
    transactions,
    securityConfig,
    primaryMpesaPhone,
    executeTransfer,
    executeBankTransfer,
    executeTillTransfer,
    executePayPalTransfer,
    isBalanceUnlocked,
  } = useBanking();

  const [mode, setMode] = useState<TransferMode>('till');
  const [sourceId, setSourceId] = useState(accounts[0]?.id || 'main');
  const [targetId, setTargetId] = useState(accounts[1]?.id || 'savings');

  // Default M-Pesa Buy Goods Till (Till 1878889 / Store 1411049)
  const [tillNumber, setTillNumber] = useState('1878889');
  const [storeNumber, setStoreNumber] = useState('1411049');
  const [tillLabel, setTillLabel] = useState('Kenyatta & Apex Merchant Till');
  const [darajaCredsReady, setDarajaCredsReady] = useState(true);

  // Bank transfer states (defaults to Equity Bank Kenya - 0610179711553)
  const defaultEquityBank = useMemo(
    () =>
      registeredBanks.find((b) => b.accountNumber === '0610179711553') ||
      registeredBanks.find((b) => b.isDefault) ||
      registeredBanks[0],
    [registeredBanks]
  );

  const [selectedBankId, setSelectedBankId] = useState<string>(defaultEquityBank?.id || 'bk-1');
  const [customBankName, setCustomBankName] = useState('Equity Bank Kenya');
  const [customAccountNumber, setCustomAccountNumber] = useState('0610179711553');
  const [customRoutingCode, setCustomRoutingCode] = useState('EQBLKENA');
  const [customAccountHolder, setCustomAccountHolder] = useState('Nancy Kenedy');

  // Mobile transaction code matching & sync
  const recentMpesaCodes = useMemo(() => {
    const seen = new Set<string>();
    const codes: Array<{ code: string; amount: number; currency: string }> = [];
    for (const tx of transactions) {
      if (tx.channel === 'mpesa' && tx.referenceCode && !seen.has(tx.referenceCode)) {
        seen.add(tx.referenceCode);
        codes.push({ code: tx.referenceCode, amount: tx.grossAmount, currency: tx.currency });
        if (codes.length >= 4) break;
      }
    }
    return codes;
  }, [transactions]);

  const [mobileTxCode, setMobileTxCode] = useState('');
  const [syncWithMobileRecord, setSyncWithMobileRecord] = useState(true);
  const [amountStr, setAmountStr] = useState('');
  const [notes, setNotes] = useState('');
  const [is2FaOpen, setIs2FaOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Live B2B Paybill (Equity 247247) & SMS status
  const [b2bConfiguredOnServer, setB2bConfiguredOnServer] = useState(false);
  const [smsConfiguredOnServer, setSmsConfiguredOnServer] = useState(false);
  const [smsEnvironment, setSmsEnvironment] = useState<'sandbox' | 'production' | null>(null);
  const [smsProvider, setSmsProvider] = useState<string | null>(null);
  const [executeLiveB2b, setExecuteLiveB2b] = useState(false);
  const [showB2bSettings, setShowB2bSettings] = useState(false);
  const [b2bPaybill, setB2bPaybill] = useState('247247');
  const [b2bShortCode, setB2bShortCode] = useState('1411049');
  const [b2bInitiatorName, setB2bInitiatorName] = useState('');
  const [b2bSecurityCredential, setB2bSecurityCredential] = useState('');
  const [b2bInitiatorPassword, setB2bInitiatorPassword] = useState('');
  const [b2bCertPem, setB2bCertPem] = useState('');
  const [b2bEnv, setB2bEnv] = useState<'production' | 'sandbox'>('production');

  // PayPal Payouts API v1 states
  const paypalWallets = useMemo(
    () => registeredWallets.filter((w) => w.provider === 'paypal'),
    [registeredWallets]
  );
  const [paypalEmail, setPaypalEmail] = useState(
    () => paypalWallets[0]?.emailOrId || 'nancy.kenedy@vault.bank'
  );
  const [paypalCurrency, setPaypalCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [paypalConfiguredOnServer, setPaypalConfiguredOnServer] = useState(false);
  const [paypalEnvOnServer, setPaypalEnvOnServer] = useState<'live' | 'sandbox'>('live');
  const [paypalFxRates, setPaypalFxRates] = useState<{
    kesPerUsd: number;
    kesPerEur: number;
    kesPerGbp: number;
    source?: string;
  }>({ kesPerUsd: 129.5, kesPerEur: 140.2, kesPerGbp: 164.5 });
  const [showPaypalSettings, setShowPaypalSettings] = useState(false);
  const [paypalClientId, setPaypalClientId] = useState('');
  const [paypalClientSecret, setPaypalClientSecret] = useState('');
  const [paypalEnv, setPaypalEnv] = useState<'live' | 'sandbox'>('live');

  useEffect(() => {
    if (isOpen) {
      setError('');
      setIsSubmitting(false);
      const funded = accounts.find((a) => a.balance > 0);
      if (funded && (accounts.find((a) => a.id === sourceId)?.balance ?? 0) <= 0) {
        setSourceId(funded.id);
      }
      if (defaultEquityBank) {
        setSelectedBankId(defaultEquityBank.id);
      }
      if (!mobileTxCode && recentMpesaCodes.length > 0) {
        setMobileTxCode(recentMpesaCodes[0].code);
      }

      fetch('/api/mpesa/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (!s) return;
          setB2bConfiguredOnServer(Boolean(s.b2bConfigured));
          setSmsConfiguredOnServer(Boolean(s.smsConfigured));
          setSmsEnvironment(s.smsEnvironment || null);
          setSmsProvider(s.smsProvider || null);
          setDarajaCredsReady(Boolean(s.hasConsumerKey && s.hasConsumerSecret));
          if (s.defaultTillNumber) setTillNumber(String(s.defaultTillNumber));
          if (s.defaultStoreNumber) setStoreNumber(String(s.defaultStoreNumber));
          if (s.b2bConfigured) setExecuteLiveB2b(true);
          if (s.b2bShortCode) setB2bShortCode(s.b2bShortCode);
          if (s.b2bInitiatorName) setB2bInitiatorName(s.b2bInitiatorName);
        })
        .catch(() => {
          // ignore
        });

      fetch('/api/paypal/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          if (!p) return;
          setPaypalConfiguredOnServer(Boolean(p.configured));
          if (p.environment === 'sandbox' || p.environment === 'live') {
            setPaypalEnvOnServer(p.environment);
            setPaypalEnv(p.environment);
          }
          if (p.fxRates) {
            setPaypalFxRates({
              kesPerUsd: Number(p.fxRates.kesPerUsd) || 129.5,
              kesPerEur: Number(p.fxRates.kesPerEur) || 140.2,
              kesPerGbp: Number(p.fxRates.kesPerGbp) || 164.5,
              source: p.fxRates.source,
            });
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, [isOpen, accounts, defaultEquityBank, recentMpesaCodes]);

  if (!isOpen) return null;

  const sourceAccount = accounts.find((a) => a.id === sourceId) || accounts[0];
  const targetAccount = accounts.find((a) => a.id === targetId) || accounts[1];
  const parsedAmount = parseFloat(amountStr) || 0;
  const activePayPalFxRate =
    paypalCurrency === 'EUR'
      ? paypalFxRates.kesPerEur
      : paypalCurrency === 'GBP'
      ? paypalFxRates.kesPerGbp
      : paypalFxRates.kesPerUsd;
  const estimatedPayPalPayout =
    sourceAccount.currency === paypalCurrency
      ? parsedAmount
      : +(parsedAmount / (activePayPalFxRate || 129.5)).toFixed(2);

  const isCustomBank = selectedBankId === 'custom';
  const activeBank = !isCustomBank
    ? registeredBanks.find((b) => b.id === selectedBankId) || defaultEquityBank
    : null;

  const resolvedBankName = isCustomBank
    ? customBankName.trim() || 'Equity Bank Kenya'
    : activeBank?.bankName || 'Equity Bank Kenya';
  const resolvedAccountNumber = isCustomBank
    ? customAccountNumber.trim()
    : activeBank?.accountNumber || '0610179711553';
  const resolvedRoutingCode = isCustomBank
    ? customRoutingCode.trim() || 'EQBLKENA'
    : activeBank?.routingCode || 'EQBLKENA';
  const resolvedAccountHolder = isCustomBank
    ? customAccountHolder.trim() || 'Nancy Kenedy'
    : activeBank?.accountHolder || 'Nancy Kenedy';

  const handleStartTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'internal' && sourceId === targetId) {
      setError('Source and destination accounts must be different.');
      return;
    }
    if (mode === 'till') {
      const cleanTill = tillNumber.replace(/\D/g, '');
      const cleanStore = storeNumber.replace(/\D/g, '');
      if (!/^\d{5,10}$/.test(cleanTill)) {
        setError('Please enter a valid M-Pesa Till Number (e.g. 1878889).');
        return;
      }
      if (!/^\d{5,10}$/.test(cleanStore)) {
        setError('Please enter a valid M-Pesa Store Number (e.g. 1411049).');
        return;
      }
    }
    if (mode === 'bank') {
      if (!resolvedBankName) {
        setError('Please enter a destination Kenyan bank name.');
        return;
      }
      if (!/^[a-zA-Z0-9-]{6,32}$/.test(resolvedAccountNumber)) {
        setError('Please enter a valid bank account number (e.g. 0610179711553).');
        return;
      }
    }
    if (mode === 'paypal') {
      const cleanEmail = paypalEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setError('Please enter a valid recipient PayPal email address.');
        return;
      }
    }
    if (parsedAmount <= 0) {
      setError('Please enter a transfer amount.');
      return;
    }
    if (mode === 'paypal' && estimatedPayPalPayout < 1) {
      setError(
        `Minimum PayPal payout is ${paypalCurrency} 1.00 (at least ${sourceAccount.currency} ${Math.ceil(activePayPalFxRate)} at current FX rate).`
      );
      return;
    }
    if (parsedAmount > sourceAccount.balance) {
      setError(
        `Insufficient funds in ${sourceAccount.name}. Available: ${formatCurrency(sourceAccount.balance, sourceAccount.currency)}`
      );
      return;
    }

    if (securityConfig.requireTwoFactor) {
      setIs2FaOpen(true);
    } else {
      handleFinalizeTransfer('pin', '1234');
    }
  };

  const handleFinalizeTransfer = async (
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator',
    _code: string
  ) => {
    setIs2FaOpen(false);
    setIsSubmitting(true);
    setError('');

    try {
      let tx;
      if (mode === 'till') {
        tx = await executeTillTransfer({
          sourceAccountId: sourceAccount.id,
          operationType: 'transfer',
          tillNumber: tillNumber.trim() || '1878889',
          storeNumber: storeNumber.trim() || '1411049',
          tillName: tillLabel.trim() || 'Kenyatta & Apex Merchant Till',
          amount: parsedAmount,
          mobileTransactionCode: mobileTxCode.trim() || undefined,
          syncLatestMobileRecord: syncWithMobileRecord,
          notifyPhone: primaryMpesaPhone || securityConfig.registeredPhone,
          executeLiveSettlement: executeLiveB2b,
          b2bOptions: executeLiveB2b
            ? {
                customB2bShortcode: b2bShortCode.trim() || storeNumber.trim() || '1411049',
                customInitiatorName: b2bInitiatorName.trim() || undefined,
                customSecurityCredential: b2bSecurityCredential.trim() || undefined,
                customInitiatorPassword: b2bInitiatorPassword.trim() || undefined,
                customCertPem: b2bCertPem.trim() || undefined,
                customEnv: b2bEnv,
              }
            : undefined,
          notes: notes.trim() || undefined,
          twoFactorMethod,
        });
      } else if (mode === 'bank') {
        tx = await executeBankTransfer({
          sourceAccountId: sourceAccount.id,
          bankName: resolvedBankName,
          bankPaybill: b2bPaybill.trim() || '247247',
          accountNumber: resolvedAccountNumber,
          routingCode: resolvedRoutingCode,
          accountHolder: resolvedAccountHolder,
          amount: parsedAmount,
          mobileTransactionCode: mobileTxCode.trim() || undefined,
          syncLatestMobileRecord: syncWithMobileRecord,
          notifyPhone: primaryMpesaPhone || securityConfig.registeredPhone,
          executeLiveSettlement: executeLiveB2b,
          b2bOptions: executeLiveB2b
            ? {
                customB2bShortcode: b2bShortCode.trim() || undefined,
                customInitiatorName: b2bInitiatorName.trim() || undefined,
                customSecurityCredential: b2bSecurityCredential.trim() || undefined,
                customInitiatorPassword: b2bInitiatorPassword.trim() || undefined,
                customCertPem: b2bCertPem.trim() || undefined,
                customEnv: b2bEnv,
              }
            : undefined,
          notes: notes.trim() || undefined,
          twoFactorMethod,
        });
      } else if (mode === 'paypal') {
        tx = await executePayPalTransfer({
          sourceAccountId: sourceAccount.id,
          recipientEmail: paypalEmail.trim().toLowerCase(),
          amount: parsedAmount,
          payoutCurrency: paypalCurrency,
          notes: notes.trim() || undefined,
          notifyPhone: primaryMpesaPhone || securityConfig.registeredPhone,
          paypalOptions:
            paypalClientId.trim() || paypalClientSecret.trim()
              ? {
                  customClientId: paypalClientId.trim() || undefined,
                  customClientSecret: paypalClientSecret.trim() || undefined,
                  customEnv: paypalEnv,
                }
              : { customEnv: paypalEnv },
          twoFactorMethod,
        });
      } else {
        tx = await executeTransfer({
          sourceAccountId: sourceAccount.id,
          targetAccountId: targetAccount.id,
          amount: parsedAmount,
          notes: notes.trim() || undefined,
          twoFactorMethod,
        });
      }

      setAmountStr('');
      setNotes('');
      onClose();
      if (onSuccessTx) onSuccessTx(tx.id);
    } catch (err: unknown) {
      setError((err as Error).message || 'Transfer failed');
      if (mode === 'paypal') {
        setShowPaypalSettings(true);
      } else if (executeLiveB2b) {
        setShowB2bSettings(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-hidden">
        <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900 z-10">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400">
                {mode === 'till' ? (
                  <Store className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : mode === 'bank' ? (
                  <Building2 className="w-4 h-4" />
                ) : mode === 'paypal' ? (
                  <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                ) : (
                  <ArrowLeftRight className="w-4 h-4" />
                )}
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {mode === 'till'
                    ? 'Transfer to M-Pesa Till 1878889'
                    : mode === 'bank'
                    ? 'Transfer from Kenyatta & Apex Vault to Bank'
                    : mode === 'paypal'
                    ? 'Transfer to PayPal Account'
                    : 'Internal Vault Transfer'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {mode === 'till'
                    ? `Till ${tillNumber || '1878889'} · Store ${storeNumber || '1411049'} · Available Daraja & SMS credentials`
                    : mode === 'bank'
                    ? 'Equity Bank Kenya (0610179711553) · Synced mobile transaction codes'
                    : mode === 'paypal'
                    ? `PayPal Payouts API v1 (${paypalEnv === 'sandbox' ? 'Sandbox' : 'Live'}) · Instant USD/EUR/GBP FX`
                    : 'Instant zero-fee transfer between your vault accounts'}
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

          <form
            id="transfer-form"
            onSubmit={handleStartTransfer}
            className="p-5 space-y-4 overflow-y-auto flex-1"
          >
            {/* Transfer Destination Mode Switcher */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('till');
                  setError('');
                }}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'till'
                    ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span>M-Pesa Till</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('bank');
                  setError('');
                }}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'bank'
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>Kenyan Bank</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('paypal');
                  setError('');
                }}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'paypal'
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>PayPal</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('internal');
                  setError('');
                }}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  mode === 'internal'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                <span>Vault Accounts</span>
              </button>
            </div>

            {/* From Kenyatta & Apex Vault Account */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                From Kenyatta &amp; Apex Vault Account
              </label>
              <select
                value={sourceId}
                onChange={(e) => {
                  setSourceId(e.target.value);
                  setError('');
                }}
                className="w-full text-xs py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {isBalanceUnlocked
                      ? `${acc.name} — Balance: ${formatCurrency(acc.balance, acc.currency)}`
                      : `${acc.name} (${acc.accountNumber}) — Balance PIN Protected`}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'till' ? (
              <>
                {/* M-Pesa Buy Goods Till 1878889 / Store 1411049 */}
                <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <Store className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>M-Pesa Buy Goods Till Destination</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTillNumber('1878889');
                        setStoreNumber('1411049');
                      }}
                      className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      Default: 1878889 / 1411049
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Till Number (PartyB)
                      </label>
                      <input
                        type="text"
                        value={tillNumber}
                        onChange={(e) => setTillNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="1878889"
                        className="w-full py-2 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Store Number (HO)
                      </label>
                      <input
                        type="text"
                        value={storeNumber}
                        onChange={(e) => setStoreNumber(e.target.value.replace(/\D/g, ''))}
                        placeholder="1411049"
                        className="w-full py-2 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Merchant Till Label
                    </label>
                    <input
                      type="text"
                      value={tillLabel}
                      onChange={(e) => setTillLabel(e.target.value)}
                      placeholder="Kenyatta & Apex Merchant Till"
                      className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2 pt-1 border-t border-emerald-200/70 dark:border-emerald-800/50">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>
                      Using available credentials:{' '}
                      <strong>
                        {darajaCredsReady
                          ? `Safaricom Daraja App (Store ${storeNumber || '1411049'})`
                          : 'Vault Ledger'}
                      </strong>
                      {smsConfiguredOnServer
                        ? ` + ${smsProvider || "Africa's Talking"} SMS (${smsEnvironment === 'sandbox' ? 'Sandbox Simulator' : 'Live'}) to ${primaryMpesaPhone || securityConfig.registeredPhone}`
                        : ''}
                      .
                    </span>
                  </div>
                </div>

                {/* Mobile Transaction Code Sync */}
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Transaction Code (Synced with Mobile)</span>
                    </label>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      Used as Receipt Ref
                    </span>
                  </div>
                  <input
                    type="text"
                    value={mobileTxCode}
                    onChange={(e) =>
                      setMobileTxCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                    }
                    placeholder="Auto-generates or syncs with latest M-Pesa code"
                    maxLength={24}
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold tracking-wider uppercase"
                  />
                  {recentMpesaCodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Recent mobile codes:
                      </span>
                      {recentMpesaCodes.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => setMobileTxCode(item.code)}
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                            mobileTxCode === item.code
                              ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          {item.code} ({item.currency} {item.amount.toLocaleString()})
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={syncWithMobileRecord}
                      onChange={(e) => setSyncWithMobileRecord(e.target.checked)}
                      className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Synchronize code across linked mobile &amp; till ledger records</span>
                  </label>
                </div>

                {/* Optional Live Daraja B2B BusinessBuyGoods Credentials */}
                <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={executeLiveB2b}
                        onChange={(e) => {
                          setExecuteLiveB2b(e.target.checked);
                          if (e.target.checked && !b2bConfiguredOnServer) {
                            setShowB2bSettings(true);
                          }
                        }}
                        className="rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>Also dispatch live Daraja B2B BusinessBuyGoods</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowB2bSettings((prev) => !prev)}
                      className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 hover:underline cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      <span>B2B Credentials</span>
                      {showB2bSettings ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  {showB2bSettings && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          B2B Shortcode (PartyA)
                        </label>
                        <input
                          type="text"
                          value={b2bShortCode}
                          onChange={(e) => setB2bShortCode(e.target.value)}
                          placeholder="1411049"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Initiator Name
                        </label>
                        <input
                          type="text"
                          value={b2bInitiatorName}
                          onChange={(e) => setB2bInitiatorName(e.target.value)}
                          placeholder="e.g. apiop_apex"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          SecurityCredential (Base64)
                        </label>
                        <input
                          type="password"
                          value={b2bSecurityCredential}
                          onChange={(e) => setB2bSecurityCredential(e.target.value)}
                          placeholder="Paste Base64 SecurityCredential (leave checkbox off to use available credentials)"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : mode === 'bank' ? (
              <>
                {/* Destination Bank Account */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      To Kenyan Bank Account
                    </label>
                    <span className="text-[10px] font-mono font-semibold text-blue-700 dark:text-blue-400">
                      Default Equity: 0610179711553
                    </span>
                  </div>
                  <select
                    value={selectedBankId}
                    onChange={(e) => {
                      setSelectedBankId(e.target.value);
                      setError('');
                    }}
                    className="w-full text-xs py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                  >
                    {registeredBanks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — Acc: {b.accountNumber}
                        {b.accountNumber === '0610179711553' || b.isDefault ? ' (Default)' : ''}
                      </option>
                    ))}
                    <option value="custom">+ Enter Another Bank Account</option>
                  </select>

                  {!isCustomBank ? (
                    <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 text-xs flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-blue-950 dark:text-blue-200">
                          {resolvedBankName}
                        </div>
                        <div className="font-mono text-[11px] text-blue-800 dark:text-blue-300 mt-0.5">
                          Acc: <strong>{resolvedAccountNumber}</strong> · Paybill {b2bPaybill} ·{' '}
                          {resolvedAccountHolder}
                        </div>
                      </div>
                      <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Bank Name
                        </label>
                        <input
                          type="text"
                          value={customBankName}
                          onChange={(e) => setCustomBankName(e.target.value)}
                          placeholder="Equity Bank Kenya"
                          className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Bank Account Number
                        </label>
                        <input
                          type="text"
                          value={customAccountNumber}
                          onChange={(e) => setCustomAccountNumber(e.target.value)}
                          placeholder="0610179711553"
                          className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Routing / SWIFT Code
                        </label>
                        <input
                          type="text"
                          value={customRoutingCode}
                          onChange={(e) => setCustomRoutingCode(e.target.value.toUpperCase())}
                          placeholder="EQBLKENA"
                          className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Account Holder Name
                        </label>
                        <input
                          type="text"
                          value={customAccountHolder}
                          onChange={(e) => setCustomAccountHolder(e.target.value)}
                          placeholder="Nancy Kenedy"
                          className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Mobile Transaction Code Sync */}
                <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/50 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                      <Hash className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Transaction Code (Synced with Mobile)</span>
                    </label>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      Used as Receipt Ref
                    </span>
                  </div>
                  <input
                    type="text"
                    value={mobileTxCode}
                    onChange={(e) =>
                      setMobileTxCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                    }
                    placeholder="Auto-syncs with latest mobile code or type M-Pesa SMS code"
                    maxLength={24}
                    className="w-full text-xs py-2 px-3 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold tracking-wider uppercase"
                  />
                  {recentMpesaCodes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        Recent mobile codes:
                      </span>
                      {recentMpesaCodes.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => setMobileTxCode(item.code)}
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                            mobileTxCode === item.code
                              ? 'bg-emerald-600 text-white border-emerald-600 font-bold'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          {item.code} ({item.currency} {item.amount.toLocaleString()})
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-[11px] text-emerald-900 dark:text-emerald-200 cursor-pointer pt-0.5">
                    <input
                      type="checkbox"
                      checked={syncWithMobileRecord}
                      onChange={(e) => setSyncWithMobileRecord(e.target.checked)}
                      className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Synchronize this code across linked mobile &amp; bank ledger records</span>
                  </label>
                </div>

                {/* Settlement Transparency & Optional Live Daraja B2B Paybill (247247) */}
                <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    <div className="text-[11px] leading-snug">
                      {b2bConfiguredOnServer || executeLiveB2b ? (
                        <span>
                          <strong>Live Safaricom B2B Paybill ({b2bPaybill})</strong> will send funds
                          to <strong>{resolvedBankName} Acc {resolvedAccountNumber}</strong>. Safaricom/Equity will send confirmation SMS to <strong>{primaryMpesaPhone || securityConfig.registeredPhone}</strong>.
                        </span>
                      ) : (
                        <span>
                          <strong>Vault Ledger Mode:</strong> Updates your vault balance &amp; ledger
                          immediately with synced codes (real fund settlement requires Daraja B2B credentials).{' '}
                          {smsConfiguredOnServer ? (
                            <span className="text-emerald-800 dark:text-emerald-300 font-semibold">
                              {smsProvider || "Africa's Talking"} SMS ({smsEnvironment === 'sandbox' ? 'Sandbox Simulator' : 'Live'}) active for{' '}
                              {primaryMpesaPhone || securityConfig.registeredPhone}.
                            </span>
                          ) : (
                            <span>No SMS gateway configured.</span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-1 border-t border-amber-200/70 dark:border-amber-800/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={executeLiveB2b}
                          onChange={(e) => {
                            setExecuteLiveB2b(e.target.checked);
                            if (e.target.checked && !b2bConfiguredOnServer) {
                              setShowB2bSettings(true);
                            }
                          }}
                          className="rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Dispatch live via Safaricom B2B Paybill ({b2bPaybill})</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowB2bSettings((prev) => !prev)}
                        className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 hover:underline cursor-pointer"
                      >
                        <Settings className="w-3 h-3" />
                        <span>B2B Credentials</span>
                        {showB2bSettings ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    {showB2bSettings && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            Bank Paybill (PartyB)
                          </label>
                          <input
                            type="text"
                            value={b2bPaybill}
                            onChange={(e) => setB2bPaybill(e.target.value)}
                            placeholder="247247 (Equity)"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            B2B Shortcode (PartyA)
                          </label>
                          <input
                            type="text"
                            value={b2bShortCode}
                            onChange={(e) => setB2bShortCode(e.target.value)}
                            placeholder="1411049"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            Environment
                          </label>
                          <select
                            value={b2bEnv}
                            onChange={(e) => setB2bEnv(e.target.value as 'production' | 'sandbox')}
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          >
                            <option value="production">Production (api.safaricom.co.ke)</option>
                            <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            Initiator Name (API Operator)
                          </label>
                          <input
                            type="text"
                            value={b2bInitiatorName}
                            onChange={(e) => setB2bInitiatorName(e.target.value)}
                            placeholder="e.g. apiop_apex"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            SecurityCredential (Base64)
                          </label>
                          <input
                            type="password"
                            value={b2bSecurityCredential}
                            onChange={(e) => setB2bSecurityCredential(e.target.value)}
                            placeholder="Paste Base64 SecurityCredential or fill Password + Cert below"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            Or Initiator Password
                          </label>
                          <input
                            type="password"
                            value={b2bInitiatorPassword}
                            onChange={(e) => setB2bInitiatorPassword(e.target.value)}
                            placeholder="API operator password"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            Safaricom Public Cert (.cer PEM)
                          </label>
                          <input
                            type="text"
                            value={b2bCertPem}
                            onChange={(e) => setB2bCertPem(e.target.value)}
                            placeholder="-----BEGIN CERTIFICATE-----..."
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            ) : mode === 'paypal' ? (
              <>
                {/* PayPal Recipient & FX Settlement */}
                <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200 dark:border-sky-800/60 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
                      <Wallet className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Recipient PayPal Account</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                        paypalConfiguredOnServer || (paypalClientId.trim() && paypalClientSecret.trim())
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                          : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      {paypalConfiguredOnServer || (paypalClientId.trim() && paypalClientSecret.trim())
                        ? `PayPal ${paypalEnv === 'sandbox' ? 'Sandbox' : 'Live'} Ready`
                        : 'PayPal Business Keys Needed'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Recipient PayPal Email Address
                    </label>
                    <input
                      type="email"
                      value={paypalEmail}
                      onChange={(e) => {
                        setPaypalEmail(e.target.value);
                        setError('');
                      }}
                      placeholder="recipient@example.com"
                      className="w-full py-2 px-3 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                      required
                    />
                    {paypalWallets.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          Linked PayPal:
                        </span>
                        {paypalWallets.map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => {
                              setPaypalEmail(w.emailOrId);
                              setError('');
                            }}
                            className={`text-[10px] font-mono px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                              paypalEmail.trim().toLowerCase() === w.emailOrId.toLowerCase()
                                ? 'bg-sky-600 text-white border-sky-600 font-bold'
                                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-500'
                            }`}
                          >
                            {w.emailOrId}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Settlement Currency Selector + Live FX Rate */}
                  <div className="pt-1 border-t border-sky-200/70 dark:border-sky-800/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5 text-sky-600" />
                        <span>PayPal Payout Currency (KES not supported by PayPal)</span>
                      </span>
                      <span className="text-[10px] font-mono text-sky-800 dark:text-sky-300">
                        1 {paypalCurrency} = KES {activePayPalFxRate.toFixed(2)}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['USD', 'EUR', 'GBP'] as const).map((cur) => (
                        <button
                          key={cur}
                          type="button"
                          onClick={() => setPaypalCurrency(cur)}
                          className={`py-1.5 px-2 rounded-lg border text-xs font-mono font-bold transition-colors cursor-pointer ${
                            paypalCurrency === cur
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-sky-400'
                          }`}
                        >
                          {cur}
                        </button>
                      ))}
                    </div>
                    {parsedAmount > 0 && (
                      <div className="p-2.5 rounded-lg bg-white/90 dark:bg-slate-900/70 border border-sky-200 dark:border-sky-800 flex items-center justify-between">
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          Recipient receives on PayPal:
                        </span>
                        <span className="font-mono font-bold text-sm text-sky-700 dark:text-sky-300">
                          {paypalCurrency} {estimatedPayPalPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* PayPal Business Payouts API Credentials Drawer */}
                <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 text-[11px] leading-snug">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        Dispatches via official <strong>PayPal Payouts API v1</strong>. Funds reflect directly in the recipient&apos;s PayPal account only when backed by an approved PayPal Business REST App with real funds in its PayPal balance.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPaypalSettings((prev) => !prev)}
                      className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 hover:underline shrink-0 cursor-pointer"
                    >
                      <Settings className="w-3 h-3" />
                      <span>PayPal API</span>
                      {showPaypalSettings ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                  </div>

                  {showPaypalSettings && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-2 border-t border-amber-200/70 dark:border-amber-800/50">
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          PayPal Environment
                        </label>
                        <select
                          value={paypalEnv}
                          onChange={(e) => setPaypalEnv(e.target.value as 'live' | 'sandbox')}
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        >
                          <option value="live">Live Production (api-m.paypal.com)</option>
                          <option value="sandbox">Sandbox Testing (api-m.sandbox.paypal.com)</option>
                        </select>
                        {paypalConfiguredOnServer && !paypalClientId && (
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-1">
                            Server already has PayPal ({paypalEnvOnServer}) credentials configured. Leave blank to use server keys.
                          </p>
                        )}
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          PayPal REST App Client ID
                        </label>
                        <input
                          type="text"
                          value={paypalClientId}
                          onChange={(e) => setPaypalClientId(e.target.value)}
                          placeholder="Paste PayPal Business Client ID"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          PayPal REST App Client Secret
                        </label>
                        <input
                          type="password"
                          value={paypalClientSecret}
                          onChange={(e) => setPaypalClientSecret(e.target.value)}
                          placeholder="Paste PayPal Business Client Secret"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Internal Destination Account */
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  To Destination Vault Account
                </label>
                <select
                  value={targetId}
                  onChange={(e) => {
                    setTargetId(e.target.value);
                    setError('');
                  }}
                  className="w-full text-xs py-2.5 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id} disabled={acc.id === sourceId}>
                      {isBalanceUnlocked
                        ? `${acc.name} — Balance: ${formatCurrency(acc.balance, acc.currency)}`
                        : `${acc.name} (${acc.accountNumber}) — Balance PIN Protected`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Amount */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Transfer Amount ({sourceAccount.currency})
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-mono">
                    Max: {isBalanceUnlocked ? formatCurrency(sourceAccount.balance, sourceAccount.currency) : '•••••• (PIN)'}
                  </span>
                  {isBalanceUnlocked && sourceAccount.balance > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmountStr(sourceAccount.balance.toString())}
                      className="text-xs text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                    >
                      All
                    </button>
                  )}
                </div>
              </div>
              <input
                type="number"
                min="1"
                step="any"
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  setError('');
                }}
                placeholder="0.00"
                className="w-full py-2.5 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums text-lg font-semibold"
                required
              />
            </div>

            <div className="p-3 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {mode === 'till'
                    ? 'Till Settlement Fee:'
                    : mode === 'bank'
                    ? 'Vault-to-Bank Fee:'
                    : mode === 'paypal'
                    ? 'Vault FX / Dispatch Fee:'
                    : 'Internal Transfer Fee:'}
                </span>
              </span>
              <span className="font-semibold">
                {mode === 'till'
                  ? `FREE (0% · Till ${tillNumber || '1878889'} / Store ${storeNumber || '1411049'})`
                  : mode === 'bank'
                  ? 'FREE (0% · Equity 0610179711553)'
                  : mode === 'paypal'
                  ? `0% Vault Fee · Settled as ${paypalCurrency}`
                  : 'FREE (0% · Instant Ledger)'}
              </span>
            </div>

            {error && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-400 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Transfer Memo (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  mode === 'till'
                    ? `e.g. Settlement to Till ${tillNumber || '1878889'} (Store ${storeNumber || '1411049'})`
                    : mode === 'bank'
                    ? `e.g. Transfer to ${resolvedBankName} ${resolvedAccountNumber}`
                    : mode === 'paypal'
                    ? `e.g. Payout to PayPal (${paypalEmail || 'recipient@example.com'})`
                    : 'e.g. Allocation to High-Yield Savings'
                }
                className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </form>

          {/* Sticky Footer with Cancel and Submit */}
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/90 flex items-center justify-between gap-3 shrink-0 z-10">
            <button
              type="button"
              onClick={onClose}
              className="py-2.5 px-4 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-600 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="transfer-form"
              disabled={isSubmitting || parsedAmount <= 0 || sourceAccount.balance <= 0}
              className="py-2.5 px-5 text-xs font-bold text-white bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>
                    {mode === 'paypal'
                      ? 'Sending PayPal Payout...'
                      : executeLiveB2b
                      ? 'Sending B2B Transfer...'
                      : 'Processing Transfer...'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'till'
                      ? executeLiveB2b
                        ? `Send Live B2B to Till ${tillNumber || '1878889'}`
                        : `Transfer to Till ${tillNumber || '1878889'}`
                      : mode === 'bank'
                      ? executeLiveB2b
                        ? `Send Live B2B to ${resolvedBankName.split(' ')[0]}`
                        : `Transfer to ${resolvedBankName.split(' ')[0]}`
                      : mode === 'paypal'
                      ? `Send ${paypalCurrency} ${estimatedPayPalPayout.toFixed(2)} to PayPal`
                      : 'Authorize Transfer'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <TwoFactorModal
        isOpen={is2FaOpen}
        onClose={() => setIs2FaOpen(false)}
        onConfirm={handleFinalizeTransfer}
        transactionDetails={{
          type: 'transfer',
          channel: mode === 'till' ? 'till' : mode === 'bank' ? 'bank' : mode === 'paypal' ? 'wallet' : 'internal',
          amount: parsedAmount,
          currency: sourceAccount.currency,
          sourceOrDest:
            mode === 'till'
              ? `${sourceAccount.name} -> M-Pesa Till ${tillNumber || '1878889'} (Store ${storeNumber || '1411049'})`
              : mode === 'bank'
              ? `${sourceAccount.name} -> ${resolvedBankName} (${resolvedAccountNumber})`
              : mode === 'paypal'
              ? `${sourceAccount.name} -> PayPal (${paypalEmail.trim()}) · ${paypalCurrency} ${estimatedPayPalPayout.toFixed(2)}`
              : `${sourceAccount.name} -> ${targetAccount.name}`,
          accountName: sourceAccount.name,
          fee: 0,
        }}
        preferredMethod={securityConfig.preferredTwoFactor}
        userPhone={securityConfig.registeredPhone}
        userPin={securityConfig.transactionPin}
      />
    </>
  );
};
