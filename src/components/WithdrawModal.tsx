import React, { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Building2,
  Wallet,
  ArrowRight,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  Settings,
  ChevronDown,
  ChevronUp,
  Hash,
  Store,
  Globe,
  Info,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { PaymentChannel } from '../types/banking';
import { calculateFee } from '../utils/feeCalculator';
import { formatCurrency } from '../utils/formatters';
import { TwoFactorModal } from './TwoFactorModal';

interface WithdrawModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenDeposit: () => void;
  onSuccessTx?: (txId: string) => void;
}

function normalizeKenyanMsisdn(raw: string): string {
  let cleaned = raw.replace(/\D/g, '');
  if (cleaned.startsWith('2540')) cleaned = '254' + cleaned.slice(4);
  else if (cleaned.startsWith('0')) cleaned = '254' + cleaned.slice(1);
  else if (cleaned.startsWith('7') || cleaned.startsWith('1')) cleaned = '254' + cleaned;
  return cleaned;
}

export const WithdrawModal: React.FC<WithdrawModalProps> = ({
  isOpen,
  onClose,
  onOpenDeposit,
  onSuccessTx,
}) => {
  const {
    accounts,
    transactions,
    registeredMpesa,
    registeredBanks,
    registeredWallets,
    securityConfig,
    primaryMpesaPhone,
    setPrimaryMpesaPhone,
    executeWithdrawal,
    executeTillTransfer,
    executePayPalTransfer,
    isBalanceUnlocked,
  } = useBanking();

  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || 'main');
  const [channel, setChannel] = useState<PaymentChannel>('mpesa');
  const [mpesaPhone, setMpesaPhone] = useState(
    primaryMpesaPhone || registeredMpesa[0]?.phoneNumber || '+254797736534'
  );
  const [saveAsPrimary, setSaveAsPrimary] = useState(true);
  const [selectedDetailId, setSelectedDetailId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [is2FaOpen, setIs2FaOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string>('');
  const [mobileCodeRef, setMobileCodeRef] = useState<string>('');

  // Default M-Pesa Buy Goods Till (1878889 / Store 1411049)
  const [tillNumber, setTillNumber] = useState<string>('1878889');
  const [storeNumber, setStoreNumber] = useState<string>('1411049');
  const [tillLabel, setTillLabel] = useState<string>('Kenyatta & Apex Merchant Till');
  const [darajaCredsReady, setDarajaCredsReady] = useState<boolean>(true);
  const [smsConfiguredOnServer, setSmsConfiguredOnServer] = useState<boolean>(false);
  const [smsProvider, setSmsProvider] = useState<string | null>(null);
  const [smsEnvironment, setSmsEnvironment] = useState<'sandbox' | 'production' | null>(null);
  const [executeLiveTillB2b, setExecuteLiveTillB2b] = useState<boolean>(false);

  // Safaricom B2C Payout Configuration
  const [b2cConfiguredOnServer, setB2cConfiguredOnServer] = useState<boolean>(false);
  const [showB2cSettings, setShowB2cSettings] = useState<boolean>(false);
  const [b2cEnv, setB2cEnv] = useState<'production' | 'sandbox'>('production');
  const [b2cShortCode, setB2cShortCode] = useState<string>('1411049');
  const [b2cCommandId, setB2cCommandId] = useState<
    'BusinessPayment' | 'SalaryPayment' | 'PromotionPayment'
  >('BusinessPayment');
  const [b2cInitiatorName, setB2cInitiatorName] = useState<string>('');
  const [b2cSecurityCredential, setB2cSecurityCredential] = useState<string>('');
  const [b2cInitiatorPassword, setB2cInitiatorPassword] = useState<string>('');
  const [b2cCertPem, setB2cCertPem] = useState<string>('');
  const [b2cConsumerKey, setB2cConsumerKey] = useState<string>('');
  const [b2cConsumerSecret, setB2cConsumerSecret] = useState<string>('');
  const [useDemoLedgerOnly, setUseDemoLedgerOnly] = useState<boolean>(false);

  // PayPal Payouts API v1 state (used when Digital Wallet = PayPal)
  const [paypalRecipientEmail, setPaypalRecipientEmail] = useState<string>(
    () => registeredWallets.find((w) => w.provider === 'paypal')?.emailOrId || 'nancy.kenedy@vault.bank'
  );
  const [paypalCurrency, setPaypalCurrency] = useState<'USD' | 'EUR' | 'GBP'>('USD');
  const [paypalConfiguredOnServer, setPaypalConfiguredOnServer] = useState<boolean>(false);
  const [paypalEnvOnServer, setPaypalEnvOnServer] = useState<'live' | 'sandbox'>('live');
  const [paypalFxRates, setPaypalFxRates] = useState<{
    kesPerUsd: number;
    kesPerEur: number;
    kesPerGbp: number;
  }>({ kesPerUsd: 129.5, kesPerEur: 140.2, kesPerGbp: 164.5 });
  const [showPaypalSettings, setShowPaypalSettings] = useState<boolean>(false);
  const [paypalClientId, setPaypalClientId] = useState<string>('');
  const [paypalClientSecret, setPaypalClientSecret] = useState<string>('');
  const [paypalEnv, setPaypalEnv] = useState<'live' | 'sandbox'>('live');

  useEffect(() => {
    if (isOpen) {
      setValidationError('');
      setIsSubmitting(false);
      if (primaryMpesaPhone) {
        setMpesaPhone(primaryMpesaPhone);
      }
      const latestMpesaTx = transactions.find((t) => t.channel === 'mpesa' && t.referenceCode);
      if (!mobileCodeRef && latestMpesaTx) {
        setMobileCodeRef(latestMpesaTx.referenceCode);
      }

      try {
        const saved = localStorage.getItem('apex_mpesa_b2c_config_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.b2cShortCode) setB2cShortCode(parsed.b2cShortCode);
          if (parsed.b2cInitiatorName) setB2cInitiatorName(parsed.b2cInitiatorName);
          if (
            parsed.b2cCommandId === 'BusinessPayment' ||
            parsed.b2cCommandId === 'SalaryPayment' ||
            parsed.b2cCommandId === 'PromotionPayment'
          ) {
            setB2cCommandId(parsed.b2cCommandId);
          }
          if (parsed.b2cEnv === 'production' || parsed.b2cEnv === 'sandbox') {
            setB2cEnv(parsed.b2cEnv);
          }
        }
      } catch {
        // ignore storage errors
      }

      fetch('/api/mpesa/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((s) => {
          if (!s) return;
          setB2cConfiguredOnServer(Boolean(s.b2cConfigured));
          setDarajaCredsReady(Boolean(s.hasConsumerKey && s.hasConsumerSecret));
          setSmsConfiguredOnServer(Boolean(s.smsConfigured));
          setSmsProvider(s.smsProvider || null);
          setSmsEnvironment(s.smsEnvironment || null);
          if (s.defaultTillNumber) setTillNumber(String(s.defaultTillNumber));
          if (s.defaultStoreNumber) setStoreNumber(String(s.defaultStoreNumber));
          if (s.b2bConfigured) setExecuteLiveTillB2b(true);
          if (s.b2cShortCode && !localStorage.getItem('apex_mpesa_b2c_config_v1')) {
            setB2cShortCode(s.b2cShortCode);
          }
          if (s.b2cInitiatorName && !localStorage.getItem('apex_mpesa_b2c_config_v1')) {
            setB2cInitiatorName(s.b2cInitiatorName);
          }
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
            });
          }
        })
        .catch(() => {
          // ignore
        });
    }
  }, [isOpen, primaryMpesaPhone]);

  if (!isOpen) return null;

  const sourceAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0];
  const parsedAmount = parseFloat(amountStr) || 0;
  const selectedWallet =
    registeredWallets.find((w) => w.id === selectedDetailId) || registeredWallets[0];
  const isPayPalWallet = channel === 'wallet' && selectedWallet?.provider === 'paypal';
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
  const feeQuote = isPayPalWallet
    ? { fee: 0, netAmount: parsedAmount, feeRateText: `0% Vault · ${paypalCurrency} Payout` }
    : calculateFee('withdrawal', channel, parsedAmount, sourceAccount.currency);
  const formattedMsisdn = normalizeKenyanMsisdn(mpesaPhone);
  const isMsisdnValid = /^254[71]\d{8}$/.test(formattedMsisdn);

  const getDestinationDetailString = (): string => {
    if (channel === 'mpesa') {
      return `Safaricom M-Pesa (${formattedMsisdn || mpesaPhone.trim()})`;
    }
    if (channel === 'till') {
      return `M-Pesa Till ${tillNumber || '1878889'} (Store ${storeNumber || '1411049'})`;
    }
    if (channel === 'bank') {
      const selected = registeredBanks.find((b) => b.id === selectedDetailId) || registeredBanks[0];
      return selected ? `${selected.bankName} (Acc: ${selected.accountNumber})` : 'Bank Account';
    }
    if (channel === 'wallet') {
      if (isPayPalWallet) {
        return `PAYPAL (${paypalRecipientEmail.trim().toLowerCase() || selectedWallet?.emailOrId}) · ${paypalCurrency} ${estimatedPayPalPayout.toFixed(2)}`;
      }
      return selectedWallet
        ? `${selectedWallet.provider.toUpperCase()} (${selectedWallet.emailOrId})`
        : 'Digital Wallet';
    }
    return 'External Account';
  };

  const handleStartWithdraw = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (sourceAccount.balance <= 0) {
      setValidationError('Account balance is KES 0.00. Please make a deposit first to fund your account.');
      return;
    }
    if (channel === 'mpesa' && !isMsisdnValid) {
      setValidationError(
        'Please enter a valid recipient Safaricom number (e.g. 0797736534, 0112345678, or 254797736534).'
      );
      return;
    }
    if (channel === 'till') {
      const cleanTill = tillNumber.replace(/\D/g, '');
      const cleanStore = storeNumber.replace(/\D/g, '');
      if (!/^\d{5,10}$/.test(cleanTill)) {
        setValidationError('Please enter a valid M-Pesa Till Number (e.g. 1878889).');
        return;
      }
      if (!/^\d{5,10}$/.test(cleanStore)) {
        setValidationError('Please enter a valid M-Pesa Store Number (e.g. 1411049).');
        return;
      }
    }
    if (parsedAmount <= 0) {
      setValidationError('Please enter a valid withdrawal amount.');
      return;
    }
    if (channel === 'mpesa' && feeQuote.netAmount < 1) {
      setValidationError('Net disbursed M-Pesa amount must be at least KES 1.');
      return;
    }
    if (isPayPalWallet) {
      const cleanEmail = paypalRecipientEmail.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setValidationError('Please enter a valid recipient PayPal email address.');
        return;
      }
      if (estimatedPayPalPayout < 1) {
        setValidationError(
          `Minimum PayPal payout is ${paypalCurrency} 1.00 (at least ${sourceAccount.currency} ${Math.ceil(activePayPalFxRate)} at current FX rate).`
        );
        return;
      }
    }
    if (parsedAmount > sourceAccount.balance) {
      setValidationError(
        `Insufficient funds. Requested ${formatCurrency(parsedAmount, sourceAccount.currency)} exceeds available balance of ${formatCurrency(sourceAccount.balance, sourceAccount.currency)}.`
      );
      return;
    }

    if (channel === 'mpesa' && saveAsPrimary && mpesaPhone.trim()) {
      setPrimaryMpesaPhone(mpesaPhone.trim());
    }

    if (securityConfig.requireTwoFactor) {
      setIs2FaOpen(true);
    } else {
      handleFinalizeWithdraw('pin', '1234');
    }
  };

  const handleFinalizeWithdraw = async (
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator',
    _code: string
  ) => {
    setIs2FaOpen(false);
    setIsSubmitting(true);
    setValidationError('');

    try {
      try {
        localStorage.setItem(
          'apex_mpesa_b2c_config_v1',
          JSON.stringify({
            b2cShortCode: b2cShortCode.trim() || '1411049',
            b2cInitiatorName: b2cInitiatorName.trim(),
            b2cCommandId,
            b2cEnv,
          })
        );
      } catch {
        // ignore
      }

      let tx;
      if (channel === 'till') {
        tx = await executeTillTransfer({
          sourceAccountId: sourceAccount.id,
          operationType: 'withdrawal',
          tillNumber: tillNumber.trim() || '1878889',
          storeNumber: storeNumber.trim() || '1411049',
          tillName: tillLabel.trim() || 'Kenyatta & Apex Merchant Till',
          amount: parsedAmount,
          mobileTransactionCode: mobileCodeRef.trim() || undefined,
          syncLatestMobileRecord: true,
          notifyPhone: primaryMpesaPhone || securityConfig.registeredPhone,
          executeLiveSettlement: executeLiveTillB2b,
          b2bOptions: executeLiveTillB2b
            ? {
                customB2bShortcode: b2cShortCode.trim() || storeNumber.trim() || '1411049',
                customInitiatorName: b2cInitiatorName.trim() || undefined,
                customSecurityCredential: b2cSecurityCredential.trim() || undefined,
                customInitiatorPassword: b2cInitiatorPassword.trim() || undefined,
                customCertPem: b2cCertPem.trim() || undefined,
                customConsumerKey: b2cConsumerKey.trim() || undefined,
                customConsumerSecret: b2cConsumerSecret.trim() || undefined,
                customEnv: b2cEnv,
              }
            : undefined,
          notes: notes.trim() || undefined,
          twoFactorMethod,
        });
      } else if (isPayPalWallet) {
        tx = await executePayPalTransfer({
          sourceAccountId: sourceAccount.id,
          recipientEmail: paypalRecipientEmail.trim().toLowerCase(),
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
        const destinationDetail = getDestinationDetailString();
        tx = await executeWithdrawal({
          accountId: sourceAccount.id,
          channel,
          destinationDetail,
          mpesaPhone: channel === 'mpesa' ? formattedMsisdn : undefined,
          simulateOnly: channel === 'mpesa' ? useDemoLedgerOnly : false,
          b2cOptions:
            channel === 'mpesa' && !useDemoLedgerOnly
              ? {
                  customB2cShortcode: b2cShortCode.trim() || undefined,
                  customInitiatorName: b2cInitiatorName.trim() || undefined,
                  customSecurityCredential: b2cSecurityCredential.trim() || undefined,
                  customInitiatorPassword: b2cInitiatorPassword.trim() || undefined,
                  customCertPem: b2cCertPem.trim() || undefined,
                  customCommandId: b2cCommandId,
                  customConsumerKey: b2cConsumerKey.trim() || undefined,
                  customConsumerSecret: b2cConsumerSecret.trim() || undefined,
                  customEnv: b2cEnv,
                }
              : undefined,
          amount: parsedAmount,
          notes: notes.trim() || undefined,
          twoFactorMethod,
          customRefCode: channel === 'bank' && mobileCodeRef.trim() ? mobileCodeRef.trim() : undefined,
        });
      }

      onClose();
      if (onSuccessTx) onSuccessTx(tx.id);
    } catch (err: unknown) {
      const msg = (err as Error).message || 'Failed to complete withdrawal';
      setValidationError(msg);
      if (isPayPalWallet) {
        setShowPaypalSettings(true);
      } else if (channel === 'mpesa' || (channel === 'till' && executeLiveTillB2b)) {
        setShowB2cSettings(true);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-hidden">
        <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900 z-10">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Withdraw Funds
                </h3>
                <span className="text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  B2C · {b2cShortCode || '1411049'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Safaricom M-Pesa B2C payout or interbank settlement
              </p>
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

          <form id="withdraw-form" onSubmit={handleStartWithdraw} className="p-5 space-y-4 overflow-y-auto flex-1">
            {/* 1. Source Account */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                1. Select Source Account
              </label>
              <div className="grid grid-cols-3 gap-2">
                {accounts.map((acc) => {
                  const isSelected = acc.id === selectedAccountId;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        setValidationError('');
                      }}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-slate-900 dark:border-slate-100 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">{acc.name}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                        {isBalanceUnlocked ? `Bal: ${formatCurrency(acc.balance, acc.currency)}` : 'Bal: •••••• (PIN)'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Zero Balance Notice if balance is 0 */}
            {sourceAccount.balance <= 0 && (
              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-3">
                <HelpCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="flex-1">
                  <span className="font-semibold">Starting balance is currently KES 0.00.</span>
                  <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                    Your account has zero balance. Deposit funds via M-Pesa STK Push first before withdrawing.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDeposit();
                    }}
                    className="mt-2 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <span>Deposit Now via M-Pesa / Bank</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* 2. Destination Channel */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                2. Select Withdrawal Destination
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('mpesa')}
                  className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    channel === 'mpesa'
                      ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Smartphone className="w-5 h-5" />
                  <span className="text-[11px] text-center">M-Pesa Mobile</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('till')}
                  className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    channel === 'till'
                      ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Store className="w-5 h-5" />
                  <span className="text-[11px] text-center">M-Pesa Till</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('bank')}
                  className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    channel === 'bank'
                      ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Building2 className="w-5 h-5" />
                  <span className="text-[11px] text-center">Bank Transfer</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChannel('wallet');
                    const paypalWallet = registeredWallets.find((w) => w.provider === 'paypal');
                    if (paypalWallet) {
                      setSelectedDetailId(paypalWallet.id);
                      setPaypalRecipientEmail(paypalWallet.emailOrId);
                    }
                    setValidationError('');
                  }}
                  className={`p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                    channel === 'wallet'
                      ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Wallet className="w-5 h-5" />
                  <span className="text-[11px] text-center">PayPal / Wallet</span>
                </button>
              </div>
            </div>

            {/* Sub-destination panel */}
            <div className="p-3.5 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              {channel === 'mpesa' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Recipient Safaricom M-Pesa Number
                    </span>
                    <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      B2C: {b2cShortCode || '1411049'}
                    </span>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-emerald-600 dark:text-emerald-400">
                      <Smartphone className="w-3.5 h-3.5" />
                    </div>
                    <input
                      type="tel"
                      value={mpesaPhone}
                      onChange={(e) => {
                        setMpesaPhone(e.target.value);
                        setValidationError('');
                      }}
                      placeholder="0797736534 or 254797736534"
                      className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                      required
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-600 dark:text-slate-400">
                      Recipient MSISDN:{' '}
                      <strong className={`font-mono ${isMsisdnValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-500'}`}>
                        {formattedMsisdn || '—'}
                      </strong>
                    </span>
                    <span className={`font-semibold ${isMsisdnValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {isMsisdnValid ? 'Valid Safaricom format' : 'Enter 07/01 number'}
                    </span>
                  </div>

                  {registeredMpesa.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {registeredMpesa.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setMpesaPhone(m.phoneNumber);
                            setValidationError('');
                          }}
                          className="text-[10px] font-mono px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                        >
                          {m.phoneNumber}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-0.5">
                    <input
                      type="checkbox"
                      id="withdraw-save-primary"
                      checked={saveAsPrimary}
                      onChange={(e) => setSaveAsPrimary(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                    />
                    <label
                      htmlFor="withdraw-save-primary"
                      className="text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer"
                    >
                      Save as my primary Safaricom M-Pesa number
                    </label>
                  </div>

                  {/* Collapsible Safaricom B2C Credentials Panel */}
                  <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700/70 space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowB2cSettings((prev) => !prev)}
                      className="w-full flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Settings className="w-3.5 h-3.5 text-emerald-600" />
                        <span>
                          Safaricom B2C Payout Credentials{' '}
                          {!b2cConfiguredOnServer && !b2cInitiatorName && '(Setup Required)'}
                        </span>
                      </span>
                      {showB2cSettings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>

                    {!b2cConfiguredOnServer && !b2cInitiatorName && !useDemoLedgerOnly && (
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 leading-snug">
                        Unlike STK deposits, sending money <strong>to</strong> your phone via Safaricom B2C requires a Safaricom <strong>B2C Shortcode</strong>, M-Pesa Portal <strong>API Operator Initiator Name</strong>, and encrypted <strong>SecurityCredential</strong>.
                      </div>
                    )}

                    {showB2cSettings && (
                      <div className="space-y-2 text-[11px] pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              Environment
                            </label>
                            <select
                              value={b2cEnv}
                              onChange={(e) => setB2cEnv(e.target.value as 'production' | 'sandbox')}
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            >
                              <option value="production">Production (api.safaricom.co.ke)</option>
                              <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              B2C Command ID
                            </label>
                            <select
                              value={b2cCommandId}
                              onChange={(e) =>
                                setB2cCommandId(
                                  e.target.value as 'BusinessPayment' | 'SalaryPayment' | 'PromotionPayment'
                                )
                              }
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            >
                              <option value="BusinessPayment">BusinessPayment</option>
                              <option value="SalaryPayment">SalaryPayment</option>
                              <option value="PromotionPayment">PromotionPayment</option>
                            </select>
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              B2C Shortcode (PartyA)
                            </label>
                            <input
                              type="text"
                              value={b2cShortCode}
                              onChange={(e) => setB2cShortCode(e.target.value)}
                              placeholder="1411049 or B2C Bulk Shortcode"
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              Initiator Name (API Operator)
                            </label>
                            <input
                              type="text"
                              value={b2cInitiatorName}
                              onChange={(e) => setB2cInitiatorName(e.target.value)}
                              placeholder="e.g. apiop_apex"
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                            SecurityCredential (Base64 Encrypted from Daraja Portal)
                          </label>
                          <input
                            type="password"
                            value={b2cSecurityCredential}
                            onChange={(e) => setB2cSecurityCredential(e.target.value)}
                            placeholder="Paste Base64 SecurityCredential (or enter Password + Cert below)"
                            className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              Or Initiator Password
                            </label>
                            <input
                              type="password"
                              value={b2cInitiatorPassword}
                              onChange={(e) => setB2cInitiatorPassword(e.target.value)}
                              placeholder="Plaintext API operator password"
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              Safaricom Public Cert (.cer PEM)
                            </label>
                            <input
                              type="text"
                              value={b2cCertPem}
                              onChange={(e) => setB2cCertPem(e.target.value)}
                              placeholder="-----BEGIN CERTIFICATE-----..."
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              B2C Consumer Key (Optional)
                            </label>
                            <input
                              type="text"
                              value={b2cConsumerKey}
                              onChange={(e) => setB2cConsumerKey(e.target.value)}
                              placeholder="Uses default app key if blank"
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                              B2C Consumer Secret (Optional)
                            </label>
                            <input
                              type="password"
                              value={b2cConsumerSecret}
                              onChange={(e) => setB2cConsumerSecret(e.target.value)}
                              placeholder="Uses default app secret if blank"
                              className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="checkbox"
                            id="withdraw-demo-only"
                            checked={useDemoLedgerOnly}
                            onChange={(e) => setUseDemoLedgerOnly(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-700 text-amber-600 focus:ring-amber-500"
                          />
                          <label
                            htmlFor="withdraw-demo-only"
                            className="text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer"
                          >
                            Record demo in-app ledger withdrawal only (no real M-Pesa payout)
                          </label>
                        </div>
                      </div>
                    )}
                  </div>

                  {b2cConfiguredOnServer && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Live Safaricom Daraja B2C payout enabled.</span>
                    </p>
                  )}
                </div>
              )}

              {channel === 'till' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Withdraw to M-Pesa Buy Goods Till</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTillNumber('1878889');
                        setStoreNumber('1411049');
                      }}
                      className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                    >
                      Default: 1878889 / Store 1411049
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        Till Number (PartyB)
                      </label>
                      <input
                        type="text"
                        value={tillNumber}
                        onChange={(e) => {
                          setTillNumber(e.target.value.replace(/\D/g, ''));
                          setValidationError('');
                        }}
                        placeholder="1878889"
                        className="w-full text-xs py-2 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                        Store Number (HO)
                      </label>
                      <input
                        type="text"
                        value={storeNumber}
                        onChange={(e) => {
                          setStoreNumber(e.target.value.replace(/\D/g, ''));
                          setValidationError('');
                        }}
                        placeholder="1411049"
                        className="w-full text-xs py-2 px-2.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1 mb-1">
                      <Hash className="w-3 h-3 text-emerald-600" />
                      <span>Match Mobile Transaction Code (Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={mobileCodeRef}
                      onChange={(e) =>
                        setMobileCodeRef(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                      }
                      placeholder="Auto-generates or enter mobile M-Pesa code"
                      maxLength={24}
                      className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold uppercase"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>
                      Using available credentials:{' '}
                      <strong>
                        {darajaCredsReady
                          ? `Safaricom Daraja App (Store ${storeNumber || '1411049'})`
                          : 'Vault Ledger'}
                      </strong>
                      {smsConfiguredOnServer
                        ? ` + ${smsProvider || "Africa's Talking"} SMS (${smsEnvironment === 'sandbox' ? 'Sandbox Simulator' : 'Live'})`
                        : ''}
                      .
                    </span>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={executeLiveTillB2b}
                      onChange={(e) => {
                        setExecuteLiveTillB2b(e.target.checked);
                        if (e.target.checked && !b2cInitiatorName) {
                          setShowB2cSettings(true);
                        }
                      }}
                      className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Also dispatch live Daraja B2B BusinessBuyGoods (requires B2B operator)</span>
                  </label>

                  {executeLiveTillB2b && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1 border-t border-slate-200 dark:border-slate-700">
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Initiator Name
                        </label>
                        <input
                          type="text"
                          value={b2cInitiatorName}
                          onChange={(e) => setB2cInitiatorName(e.target.value)}
                          placeholder="e.g. apiop_apex"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          SecurityCredential (Base64)
                        </label>
                        <input
                          type="password"
                          value={b2cSecurityCredential}
                          onChange={(e) => setB2cSecurityCredential(e.target.value)}
                          placeholder="Base64 SecurityCredential"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {channel === 'bank' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Disburse to Kenyan Bank Account
                    </span>
                    <span className="text-[10px] font-mono text-blue-700 dark:text-blue-400 font-semibold">
                      Default: 0610179711553
                    </span>
                  </div>
                  <select
                    value={selectedDetailId || (registeredBanks[0]?.id ?? '')}
                    onChange={(e) => setSelectedDetailId(e.target.value)}
                    className="w-full text-xs py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                  >
                    {registeredBanks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bankName} — Acc: {b.accountNumber} ({b.routingCode})
                      </option>
                    ))}
                  </select>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1 mb-1">
                      <Hash className="w-3 h-3 text-emerald-600" />
                      <span>Match Mobile Transaction Code (Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={mobileCodeRef}
                      onChange={(e) =>
                        setMobileCodeRef(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))
                      }
                      placeholder="Enter mobile M-Pesa code (e.g. UKD7X9A2BC)"
                      maxLength={24}
                      className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold uppercase"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Real-time RTGS / PESALINK interbank transfer with matched reference code.
                  </p>
                </div>
              )}

              {channel === 'wallet' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Disburse to Digital Wallet
                    </span>
                    {isPayPalWallet && (
                      <span
                        className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full border ${
                          paypalConfiguredOnServer || (paypalClientId.trim() && paypalClientSecret.trim())
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                            : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        }`}
                      >
                        {paypalConfiguredOnServer || (paypalClientId.trim() && paypalClientSecret.trim())
                          ? `PayPal ${paypalEnv === 'sandbox' ? 'Sandbox' : 'Live'} Ready`
                          : 'PayPal API Keys Needed'}
                      </span>
                    )}
                  </div>
                  <select
                    value={selectedDetailId || (registeredWallets[0]?.id ?? '')}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedDetailId(nextId);
                      const matched = registeredWallets.find((w) => w.id === nextId);
                      if (matched?.provider === 'paypal') {
                        setPaypalRecipientEmail(matched.emailOrId);
                      }
                      setValidationError('');
                    }}
                    className="w-full text-xs py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    {registeredWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.provider.replace('_', ' ').toUpperCase()} ({w.emailOrId})
                      </option>
                    ))}
                  </select>

                  {isPayPalWallet && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700/70">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                          Recipient PayPal Email
                        </label>
                        <input
                          type="email"
                          value={paypalRecipientEmail}
                          onChange={(e) => {
                            setPaypalRecipientEmail(e.target.value);
                            setValidationError('');
                          }}
                          placeholder="recipient@example.com"
                          className="w-full text-xs py-2 px-3 rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-slate-600 dark:text-slate-400 flex items-center gap-1">
                            <Globe className="w-3.5 h-3.5 text-sky-600" />
                            <span>PayPal Settlement Currency</span>
                          </span>
                          <span className="font-mono text-sky-700 dark:text-sky-400">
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
                          <div className="p-2 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/60 flex items-center justify-between text-[11px]">
                            <span className="text-sky-900 dark:text-sky-200">PayPal Payout Equivalent:</span>
                            <span className="font-mono font-bold text-sky-800 dark:text-sky-300">
                              {paypalCurrency} {estimatedPayPalPayout.toFixed(2)}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* PayPal Business API Drawer */}
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 space-y-2 text-[11px]">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-1.5 text-amber-900 dark:text-amber-200 leading-snug">
                            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <span>
                              Executes via <strong>PayPal Payouts API v1</strong>. Requires PayPal Business Client ID &amp; Secret with funded PayPal balance.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowPaypalSettings((prev) => !prev)}
                            className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1 shrink-0 hover:underline cursor-pointer"
                          >
                            <Settings className="w-3 h-3" />
                            <span>API Keys</span>
                            {showPaypalSettings ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        {showPaypalSettings && (
                          <div className="space-y-2 pt-1.5 border-t border-amber-200/70 dark:border-amber-800/50">
                            <div>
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
                                <p className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5">
                                  Server PayPal ({paypalEnvOnServer}) keys active. Leave blank to use server config.
                                </p>
                              )}
                            </div>
                            <div>
                              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                                PayPal Client ID
                              </label>
                              <input
                                type="text"
                                value={paypalClientId}
                                onChange={(e) => setPaypalClientId(e.target.value)}
                                placeholder="Paste PayPal Business Client ID"
                                className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                              />
                            </div>
                            <div>
                              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                                PayPal Client Secret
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
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Amount */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  3. Enter Withdrawal Amount ({sourceAccount.currency})
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 font-mono">
                    Available: {isBalanceUnlocked ? formatCurrency(sourceAccount.balance, sourceAccount.currency) : '•••••• (PIN)'}
                  </span>
                  {isBalanceUnlocked && sourceAccount.balance > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmountStr(sourceAccount.balance.toString())}
                      className="text-xs text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                    >
                      Max
                    </button>
                  )}
                </div>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 font-semibold text-sm">
                  {sourceAccount.currency === 'KES' ? 'KES' : '$'}
                </div>
                <input
                  type="number"
                  min={channel === 'mpesa' || channel === 'till' ? '1' : '5'}
                  max={sourceAccount.balance}
                  step="any"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    setValidationError('');
                  }}
                  className="w-full pl-14 pr-4 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums text-xl font-bold focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-emerald-500"
                  placeholder="0.00"
                  required
                />
              </div>
            </div>

            {/* 4. Minimal Fee Quote */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Account Debit (Gross):</span>
                <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {formatCurrency(parsedAmount, sourceAccount.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Minimal Transaction Fee ({feeQuote.feeRateText}):</span>
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {formatCurrency(feeQuote.fee, sourceAccount.currency)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-semibold">
                <span className="text-slate-900 dark:text-white">Net Disbursed to {channel.toUpperCase()}:</span>
                <span className="font-mono tabular-nums text-sm text-slate-900 dark:text-white">
                  {formatCurrency(feeQuote.netAmount, sourceAccount.currency)}
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-400 pt-1">
                <span>Remaining Account Balance:</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {isBalanceUnlocked
                    ? formatCurrency(Math.max(0, sourceAccount.balance - parsedAmount), sourceAccount.currency)
                    : '••••••'}
                </span>
              </div>
            </div>

            {validationError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-400 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{validationError}</span>
              </div>
            )}

            {/* Optional Memo */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Withdrawal Reason / Memo (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Utility bill payment or emergency cash"
                className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-slate-900"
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
              form="withdraw-form"
              disabled={isSubmitting || parsedAmount <= 0 || sourceAccount.balance <= 0}
              className="py-2.5 px-5 text-xs font-bold text-white bg-slate-900 dark:bg-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>
                    {channel === 'till'
                      ? `Settling to Till ${tillNumber || '1878889'}...`
                      : channel === 'mpesa'
                      ? 'Sending M-Pesa B2C...'
                      : isPayPalWallet
                      ? 'Sending PayPal Payout...'
                      : 'Processing Withdrawal...'}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {channel === 'till'
                      ? `Withdraw to Till ${tillNumber || '1878889'}`
                      : isPayPalWallet
                      ? `Send ${paypalCurrency} ${estimatedPayPalPayout.toFixed(2)} to PayPal`
                      : 'Authorize & Withdraw'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* 2FA Modal */}
      <TwoFactorModal
        isOpen={is2FaOpen}
        onClose={() => setIs2FaOpen(false)}
        onConfirm={handleFinalizeWithdraw}
        transactionDetails={{
          type: 'withdrawal',
          channel,
          amount: parsedAmount,
          currency: sourceAccount.currency,
          sourceOrDest: getDestinationDetailString(),
          accountName: sourceAccount.name,
          fee: feeQuote.fee,
        }}
        preferredMethod={securityConfig.preferredTwoFactor}
        userPhone={securityConfig.registeredPhone}
        userPin={securityConfig.transactionPin}
      />
    </>
  );
};
