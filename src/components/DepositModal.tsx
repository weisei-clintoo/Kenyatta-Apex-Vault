import React, { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Building2,
  CreditCard,
  Wallet,
  ArrowRight,
  CheckCircle2,
  Settings,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useBanking } from '../context/BankingContext';
import { PaymentChannel } from '../types/banking';
import { calculateFee } from '../utils/feeCalculator';
import { formatCurrency } from '../utils/formatters';
import { TwoFactorModal } from './TwoFactorModal';
import { MpesaStkPushPrompt } from './MpesaStkPushPrompt';

interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccessTx?: (txId: string) => void;
}

export const DepositModal: React.FC<DepositModalProps> = ({ isOpen, onClose, onSuccessTx }) => {
  const {
    accounts,
    registeredMpesa,
    registeredBanks,
    registeredCards,
    registeredWallets,
    securityConfig,
    executeDeposit,
    primaryMpesaPhone,
    setPrimaryMpesaPhone,
    isBalanceUnlocked,
  } = useBanking();

  const [selectedAccountId, setSelectedAccountId] = useState(accounts[0]?.id || 'main');
  const [channel, setChannel] = useState<PaymentChannel>('mpesa');
  const [customPhone, setCustomPhone] = useState(primaryMpesaPhone || registeredMpesa[0]?.phoneNumber || '+254797736534');
  const [saveAsPrimary, setSaveAsPrimary] = useState(true);
  const [selectedDetailId, setSelectedDetailId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('500');
  const [notes, setNotes] = useState<string>('');
  const [is2FaOpen, setIs2FaOpen] = useState(false);
  const [isStkOpen, setIsStkOpen] = useState(false);
  const [amountError, setAmountError] = useState('');
  const [phoneError, setPhoneError] = useState('');

  // Optional M-Pesa gateway settings
  const [showGatewayOptions, setShowGatewayOptions] = useState(false);
  const [transactionType, setTransactionType] = useState<'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'>('CustomerBuyGoodsOnline');
  const [customEnv, setCustomEnv] = useState<'production' | 'sandbox'>('production');
  const [customShortcode, setCustomShortcode] = useState('1411049');
  const [customPartyB, setCustomPartyB] = useState('1878889');
  const [customPasskey, setCustomPasskey] = useState('');
  const [customConsumerKey, setCustomConsumerKey] = useState('');
  const [customConsumerSecret, setCustomConsumerSecret] = useState('');

  useEffect(() => {
    if (isOpen && primaryMpesaPhone) {
      setCustomPhone(primaryMpesaPhone);
      setPhoneError('');
    }
    if (isOpen) {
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
            // ignore
          });
      }
    }
  }, [isOpen, primaryMpesaPhone]);

  if (!isOpen) return null;

  const targetAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0];
  const parsedAmount = parseFloat(amountStr) || 0;
  const feeQuote = calculateFee('deposit', channel, parsedAmount, targetAccount?.currency || 'KES');

  // Determine method detail string
  const getMethodDetailString = (): string => {
    if (channel === 'mpesa') {
      return `Safaricom M-Pesa (${customPhone})`;
    }
    if (channel === 'bank') {
      const selected = registeredBanks.find((b) => b.id === selectedDetailId) || registeredBanks[0];
      return selected ? `${selected.bankName} (•••• ${selected.accountNumber.slice(-4)})` : 'Bank Transfer';
    }
    if (channel === 'card') {
      const selected = registeredCards.find((c) => c.id === selectedDetailId) || registeredCards[0];
      return selected ? `${selected.brand.toUpperCase()} (•••• ${selected.last4})` : 'Debit/Credit Card';
    }
    if (channel === 'wallet') {
      const selected = registeredWallets.find((w) => w.id === selectedDetailId) || registeredWallets[0];
      return selected ? `${selected.provider.toUpperCase()} (${selected.emailOrId})` : 'Digital Wallet';
    }
    return 'Direct Deposit';
  };

  const normalizeKenyanMsisdn = (raw: string): string => {
    let cleaned = raw.replace(/\D/g, '');
    if (cleaned.startsWith('2540')) cleaned = '254' + cleaned.slice(4);
    else if (cleaned.startsWith('0')) cleaned = '254' + cleaned.slice(1);
    else if (cleaned.startsWith('7') || cleaned.startsWith('1')) cleaned = '254' + cleaned;
    return cleaned;
  };

  const formattedMsisdn = normalizeKenyanMsisdn(customPhone);
  const isMsisdnValid = /^254[71]\d{8}$/.test(formattedMsisdn);

  const handleStartDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    setAmountError('');
    setPhoneError('');

    if (channel === 'mpesa' && !isMsisdnValid) {
      setPhoneError(
        'Please enter a valid Safaricom phone number (e.g., 0797736534, 0112345678, or +254797736534).'
      );
      return;
    }

    if (parsedAmount < 1) {
      setAmountError('Minimum deposit amount is Ksh 1.');
      return;
    }
    if (parsedAmount > 300000 && channel === 'mpesa') {
      setAmountError('Maximum single transaction limit on Safaricom M-Pesa is Ksh 300,000.');
      return;
    }
    if (parsedAmount > 900000000) {
      setAmountError('Maximum deposit amount allowed is Ksh 900,000,000.');
      return;
    }

    if (channel === 'mpesa') {
      const trimmedPhone = customPhone.trim();
      if (trimmedPhone !== customPhone) setCustomPhone(trimmedPhone);
      if (saveAsPrimary && trimmedPhone) {
        setPrimaryMpesaPhone(trimmedPhone);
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
        // ignore
      }
      // Direct Safaricom M-Pesa STK Push prompt dispatched to the user's mobile phone!
      setIsStkOpen(true);
    } else {
      if (securityConfig.requireTwoFactor) {
        setIs2FaOpen(true);
      } else {
        handleFinalizeDeposit('pin', '1234');
      }
    }
  };

  const handleFinalizeDeposit = async (
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator',
    _code: string,
    customRefCode?: string,
    stkMeta?: {
      checkoutRequestId?: string;
      verifiedByDaraja?: boolean;
      isSimulated?: boolean;
    }
  ) => {
    try {
      const methodDetail = getMethodDetailString();
      const tx = await executeDeposit({
        accountId: targetAccount.id,
        channel,
        methodDetail,
        amount: parsedAmount,
        notes: notes.trim() || undefined,
        twoFactorMethod,
        customRefCode,
        checkoutRequestId: stkMeta?.checkoutRequestId,
        verifiedByDaraja: stkMeta?.verifiedByDaraja,
        isSimulated: stkMeta?.isSimulated,
      });

      try {
        confetti({
          particleCount: 75,
          spread: 80,
          origin: { y: 0.6 },
        });
      } catch {
        // no-op
      }

      setIs2FaOpen(false);
      setIsStkOpen(false);
      onClose();
      if (onSuccessTx) onSuccessTx(tx.id);
    } catch (err: unknown) {
      setAmountError((err as Error).message || 'Failed to deposit funds');
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in overflow-hidden">
        {/* Compact, well-proportioned modal window */}
        <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
          {/* Sticky, always visible Header with prominent Close button */}
          <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between shrink-0 bg-white dark:bg-slate-900 z-10">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Deposit Funds
                </h3>
                <span className="text-[10px] font-mono font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800">
                  {transactionType === 'CustomerBuyGoodsOnline'
                    ? `Till ${customPartyB || '1878889'}`
                    : `Shortcode ${customShortcode || '1411049'}`}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Instant top-up from Ksh 5 to Ksh 900,000,000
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

          {/* Scrollable Form Body */}
          <form
            id="deposit-form"
            onSubmit={handleStartDeposit}
            className="p-5 space-y-4 overflow-y-auto flex-1"
          >
            {/* 1. Target Account */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                1. Destination Account
              </label>
              <div className="grid grid-cols-3 gap-2">
                {accounts.map((acc) => {
                  const isSelected = acc.id === selectedAccountId;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedAccountId(acc.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30 text-slate-900 dark:text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{acc.name}</div>
                      <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                        {isBalanceUnlocked ? formatCurrency(acc.balance, acc.currency) : `${acc.currency} ••••••`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Deposit Channel */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                2. Deposit Method
              </label>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => setChannel('mpesa')}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    channel === 'mpesa'
                      ? 'border-emerald-600 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-xs">M-Pesa</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('bank')}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    channel === 'bank'
                      ? 'border-blue-600 bg-blue-500/10 text-blue-700 dark:text-blue-400 font-bold shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs">Bank</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('card')}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    channel === 'card'
                      ? 'border-indigo-600 bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 font-bold shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <CreditCard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span className="text-xs">Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('wallet')}
                  className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition-all cursor-pointer ${
                    channel === 'wallet'
                      ? 'border-purple-600 bg-purple-500/10 text-purple-700 dark:text-purple-400 font-bold shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <Wallet className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span className="text-xs">Wallet</span>
                </button>
              </div>
            </div>

            {/* M-Pesa Phone Number Input */}
            {channel === 'mpesa' && (
              <div className="p-3.5 bg-emerald-50/60 dark:bg-emerald-950/30 rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Registered Safaricom Mobile Number:</span>
                  </label>
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono font-semibold">
                    {transactionType === 'CustomerBuyGoodsOnline'
                      ? `Till ${customPartyB || '1878889'} (Store ${customShortcode || '1411049'})`
                      : `Paybill ${customShortcode || '1411049'}`}
                  </span>
                </div>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-emerald-600 dark:text-emerald-400">
                    <Smartphone className="w-3.5 h-3.5" />
                  </div>
                  <input
                    type="tel"
                    value={customPhone}
                    onChange={(e) => {
                      setCustomPhone(e.target.value);
                      setPhoneError('');
                    }}
                    placeholder="0797736534, 0112345678, or +254797736534"
                    className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                    required
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-600 dark:text-slate-400">
                    Daraja MSISDN:{' '}
                    <strong className={`font-mono ${isMsisdnValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-500'}`}>
                      {formattedMsisdn || '—'}
                    </strong>
                  </span>
                  <span className={`font-semibold ${isMsisdnValid ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {isMsisdnValid ? 'Valid Safaricom format' : 'Enter 07/01 number'}
                  </span>
                </div>

                {phoneError && (
                  <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{phoneError}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-0.5">
                  <input
                    type="checkbox"
                    id="save-deposit-primary"
                    checked={saveAsPrimary}
                    onChange={(e) => setSaveAsPrimary(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                  />
                  <label
                    htmlFor="save-deposit-primary"
                    className="text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer"
                  >
                    Save as my registered handset for all future STK Pushes
                  </label>
                </div>

                {/* Collapsible Paybill / Buy Goods Till override */}
                <div className="pt-1 border-t border-emerald-200/70 dark:border-emerald-800/50">
                  <button
                    type="button"
                    onClick={() => setShowGatewayOptions((prev) => !prev)}
                    className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1 cursor-pointer hover:underline"
                  >
                    <Settings className="w-3 h-3" />
                    <span>Paybill / Till Gateway Options</span>
                    {showGatewayOptions ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>

                  {showGatewayOptions && (
                    <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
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
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                        >
                          <option value="production">Production (api.safaricom.co.ke)</option>
                          <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Channel Type
                        </label>
                        <select
                          value={transactionType}
                          onChange={(e) =>
                            setTransactionType(
                              e.target.value as 'CustomerPayBillOnline' | 'CustomerBuyGoodsOnline'
                            )
                          }
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                        >
                          <option value="CustomerPayBillOnline">Paybill (CustomerPayBillOnline)</option>
                          <option value="CustomerBuyGoodsOnline">Buy Goods Till (CustomerBuyGoodsOnline)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Shortcode
                        </label>
                        <input
                          type="text"
                          value={customShortcode}
                          onChange={(e) => setCustomShortcode(e.target.value)}
                          placeholder={customEnv === 'sandbox' ? '174379' : '1411049'}
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Till / PartyB (Optional)
                        </label>
                        <input
                          type="text"
                          value={customPartyB}
                          onChange={(e) => setCustomPartyB(e.target.value)}
                          placeholder="Same as Shortcode if Paybill"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Consumer Key (Optional)
                        </label>
                        <input
                          type="text"
                          value={customConsumerKey}
                          onChange={(e) => setCustomConsumerKey(e.target.value)}
                          placeholder="Leave blank for server default"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Consumer Secret (Optional)
                        </label>
                        <input
                          type="password"
                          value={customConsumerSecret}
                          onChange={(e) => setCustomConsumerSecret(e.target.value)}
                          placeholder="Leave blank for server default"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-0.5">
                          Custom Passkey (Optional)
                        </label>
                        <input
                          type="password"
                          value={customPasskey}
                          onChange={(e) => setCustomPasskey(e.target.value)}
                          placeholder="Default live passkey"
                          className="w-full py-1.5 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>The Lipa Na M-Pesa STK prompt will appear directly on this phone screen.</span>
                </p>
              </div>
            )}

            {channel === 'bank' && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Linked Bank Account
                </span>
                <select
                  value={selectedDetailId || (registeredBanks[0]?.id ?? '')}
                  onChange={(e) => setSelectedDetailId(e.target.value)}
                  className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {registeredBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bankName} (•••• {b.accountNumber.slice(-4)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {channel === 'card' && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Saved Card
                </span>
                <select
                  value={selectedDetailId || (registeredCards[0]?.id ?? '')}
                  onChange={(e) => setSelectedDetailId(e.target.value)}
                  className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {registeredCards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.brand.toUpperCase()} ending in {c.last4}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {channel === 'wallet' && (
              <div className="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1.5">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Digital Wallet
                </span>
                <select
                  value={selectedDetailId || (registeredWallets[0]?.id ?? '')}
                  onChange={(e) => setSelectedDetailId(e.target.value)}
                  className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {registeredWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.provider.replace('_', ' ').toUpperCase()} ({w.emailOrId})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 3. Deposit Amount (Ksh 5 to 900,000,000) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider">
                  3. Deposit Amount ({targetAccount.currency})
                </label>
                <span className="text-slate-400 font-mono text-[11px]">
                  Ksh 5 – 900,000,000
                </span>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 font-bold text-sm">
                  {targetAccount.currency === 'KES' ? 'KES' : '$'}
                </div>
                <input
                  type="number"
                  min={channel === 'mpesa' ? '1' : '5'}
                  max={channel === 'mpesa' ? '300000' : '900000000'}
                  step="any"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    setAmountError('');
                  }}
                  className="w-full pl-14 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tabular-nums text-lg font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  placeholder="0.00"
                  required
                />
              </div>

              {amountError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {amountError}
                </div>
              )}

              {/* Extended presets covering Ksh 5 up to 900 Million */}
              <div className="flex flex-wrap gap-1 pt-0.5">
                {[5, 100, 1000, 10000, 100000, 5000000, 50000000, 900000000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmountStr(preset.toString());
                      setAmountError('');
                    }}
                    className={`py-1 px-2 text-[11px] font-mono rounded-lg border transition-all cursor-pointer ${
                      amountStr === preset.toString()
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent font-bold'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {preset === 900000000
                      ? 'KES 900M'
                      : preset >= 1000000
                      ? `KES ${preset / 1000000}M`
                      : preset === 5
                      ? 'KES 5 (Min)'
                      : `KES ${preset.toLocaleString()}`}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. Real-time Fee Quote */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-1 text-xs">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Requested Deposit:</span>
                <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                  {formatCurrency(parsedAmount, targetAccount.currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Processing Fee ({feeQuote.feeRateText}):</span>
                <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                  {feeQuote.fee === 0 ? 'FREE (0.00)' : formatCurrency(feeQuote.fee, targetAccount.currency)}
                </span>
              </div>
              <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 flex justify-between font-bold">
                <span className="text-slate-900 dark:text-white">Net Credited:</span>
                <span className="font-mono tabular-nums text-sm text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(feeQuote.netAmount, targetAccount.currency)}
                </span>
              </div>
            </div>
          </form>

          {/* Sticky, always visible Footer with Cancel & Submit */}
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
              form="deposit-form"
              disabled={parsedAmount < 1 || parsedAmount > 900000000}
              className="py-2.5 px-5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors shadow-sm disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <span>{channel === 'mpesa' ? 'Send STK Push to Mobile' : 'Deposit Funds'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Real Safaricom M-Pesa STK Push Modal */}
      <MpesaStkPushPrompt
        isOpen={isStkOpen}
        onClose={() => setIsStkOpen(false)}
        onSuccess={(pin, meta) =>
          handleFinalizeDeposit('pin', pin, meta?.referenceCode, {
            checkoutRequestId: meta?.checkoutRequestId,
            verifiedByDaraja: meta?.verifiedByDaraja,
            isSimulated: meta?.isSimulated,
          })
        }
        amount={parsedAmount}
        phone={formattedMsisdn || customPhone}
        accountName={targetAccount.name}
        stkOptions={{
          accountReference: 'ApexVault',
          transactionDesc: 'ApexDeposit',
          transactionType,
          partyB: customPartyB.trim() || undefined,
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

      {/* Standard 2FA Modal for Bank/Card/Wallet */}
      <TwoFactorModal
        isOpen={is2FaOpen}
        onClose={() => setIs2FaOpen(false)}
        onConfirm={handleFinalizeDeposit}
        transactionDetails={{
          type: 'deposit',
          channel,
          amount: parsedAmount,
          currency: targetAccount.currency,
          sourceOrDest: getMethodDetailString(),
          accountName: targetAccount.name,
          fee: feeQuote.fee,
        }}
        preferredMethod={securityConfig.preferredTwoFactor}
        userPhone={securityConfig.registeredPhone}
        userPin={securityConfig.transactionPin}
      />
    </>
  );
};
