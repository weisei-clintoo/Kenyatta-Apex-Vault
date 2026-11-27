import React, { useState } from 'react';
import {
  Smartphone,
  Building2,
  CreditCard,
  Wallet,
  Plus,
  Trash2,
  CheckCircle2,
  ArrowDownLeft,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { RegisteredWallet } from '../types/banking';
import { MpesaStkPushForm } from './MpesaStkPushForm';

interface PaymentMethodsManagerProps {
  onOpenDeposit: () => void;
}

export const PaymentMethodsManager: React.FC<PaymentMethodsManagerProps> = ({ onOpenDeposit }) => {
  const {
    registeredMpesa,
    registeredBanks,
    registeredCards,
    registeredWallets,
    addMpesaNumber,
    removeMpesaNumber,
    addBankAccount,
    removeBankAccount,
    addCard,
    removeCard,
    addWallet,
    removeWallet,
  } = useBanking();

  const [activeTab, setActiveTab] = useState<'mpesa' | 'bank' | 'card' | 'wallet'>('mpesa');

  // New M-Pesa state
  const [phoneInput, setPhoneInput] = useState('+254 7');
  const [phoneLabel, setPhoneLabel] = useState('Personal Safaricom');

  // New Bank state
  const [bankName, setBankName] = useState('Co-operative Bank of Kenya');
  const [bankAccNumber, setBankAccNumber] = useState('');
  const [bankHolder, setBankHolder] = useState('Nancy Kenedy');

  // New Card state
  const [cardBrand, setCardBrand] = useState<'visa' | 'mastercard'>('visa');
  const [cardLast4, setCardLast4] = useState('5541');
  const [cardHolder, setCardHolder] = useState('Nancy Kenedy');
  const [cardExpMonth, setCardExpMonth] = useState('09');
  const [cardExpYear, setCardExpYear] = useState('30');

  // New Wallet state
  const [walletProvider, setWalletProvider] = useState<'paypal' | 'apple_pay' | 'google_pay' | 'chipper'>('paypal');
  const [walletEmail, setWalletEmail] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);

  const handleAddMpesa = (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneInput.trim().length >= 10) {
      addMpesaNumber(phoneInput.trim(), phoneLabel.trim());
      setPhoneInput('+254 7');
      setShowAddForm(false);
    }
  };

  const handleAddBank = (e: React.FormEvent) => {
    e.preventDefault();
    if (bankName.trim() && bankAccNumber.trim()) {
      addBankAccount(bankName.trim(), bankAccNumber.trim(), 'KENACH', bankHolder.trim());
      setBankAccNumber('');
      setShowAddForm(false);
    }
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (cardLast4.length === 4) {
      addCard({
        brand: cardBrand,
        last4: cardLast4,
        expiryMonth: cardExpMonth,
        expiryYear: cardExpYear,
        cardholderName: cardHolder.trim(),
      });
      setShowAddForm(false);
    }
  };

  const handleAddWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (walletEmail.trim()) {
      addWallet(walletProvider, walletEmail.trim());
      setWalletEmail('');
      setShowAddForm(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Integrated Payment Channels & Methods
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Manage your registered Safaricom M-Pesa numbers, linked bank accounts, cards, and digital wallets
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          className="py-1.5 px-3 rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{showAddForm ? 'Cancel' : 'Link New Method'}</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto text-xs">
        <button
          type="button"
          onClick={() => {
            setActiveTab('mpesa');
            setShowAddForm(false);
          }}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'mpesa'
              ? 'bg-emerald-600 text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Safaricom M-Pesa ({registeredMpesa.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('bank');
            setShowAddForm(false);
          }}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'bank'
              ? 'bg-blue-600 text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Bank Accounts ({registeredBanks.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('card');
            setShowAddForm(false);
          }}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'card'
              ? 'bg-indigo-600 text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>Credit / Debit Cards ({registeredCards.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('wallet');
            setShowAddForm(false);
          }}
          className={`px-3 py-1.5 rounded-lg flex items-center gap-2 font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'wallet'
              ? 'bg-purple-600 text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Wallet className="w-3.5 h-3.5" />
          <span>Digital Wallets ({registeredWallets.length})</span>
        </button>
      </div>

      {/* Add Form Accordion if opened */}
      {showAddForm && (
        <div className="p-5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800">
          {activeTab === 'mpesa' && (
            <form onSubmit={handleAddMpesa} className="max-w-md space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Link Safaricom M-Pesa Number
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+254 7XX XXX XXX"
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Label
                  </label>
                  <input
                    type="text"
                    value={phoneLabel}
                    onChange={(e) => setPhoneLabel(e.target.value)}
                    placeholder="e.g. Work phone"
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 transition-colors cursor-pointer"
              >
                Save & Verify Safaricom Line
              </button>
            </form>
          )}

          {activeTab === 'bank' && (
            <form onSubmit={handleAddBank} className="max-w-md space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Link Checking or Savings Bank Account
              </h4>
              <div className="space-y-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Bank Institution
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. Equity Bank / KCB / Absa"
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Account Number
                    </label>
                    <input
                      type="text"
                      value={bankAccNumber}
                      onChange={(e) => setBankAccNumber(e.target.value)}
                      placeholder="123456789012"
                      className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Account Holder
                    </label>
                    <input
                      type="text"
                      value={bankHolder}
                      onChange={(e) => setBankHolder(e.target.value)}
                      className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 transition-colors cursor-pointer"
              >
                Link Bank Account
              </button>
            </form>
          )}

          {activeTab === 'card' && (
            <form onSubmit={handleAddCard} className="max-w-md space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Add Credit or Debit Card
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Card Brand
                  </label>
                  <select
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value as 'visa' | 'mastercard')}
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="visa">Visa</option>
                    <option value="mastercard">Mastercard</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Last 4 Digits
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
                    placeholder="4242"
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-500 transition-colors cursor-pointer"
              >
                Save Card
              </button>
            </form>
          )}

          {activeTab === 'wallet' && (
            <form onSubmit={handleAddWallet} className="max-w-md space-y-3">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                Connect Digital Wallet
              </h4>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Wallet Provider
                  </label>
                  <select
                    value={walletProvider}
                    onChange={(e) => setWalletProvider(e.target.value as RegisteredWallet['provider'])}
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                  >
                    <option value="paypal">PayPal</option>
                    <option value="apple_pay">Apple Pay</option>
                    <option value="google_pay">Google Pay</option>
                    <option value="chipper">Chipper Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Email / Wallet ID
                  </label>
                  <input
                    type="text"
                    value={walletEmail}
                    onChange={(e) => setWalletEmail(e.target.value)}
                    placeholder="account@domain.com"
                    className="w-full text-xs py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
              </div>
              <button
                type="submit"
                className="py-2 px-4 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-500 transition-colors cursor-pointer"
              >
                Connect Wallet
              </button>
            </form>
          )}
        </div>
      )}

      {/* Method List */}
      <div className="p-5 space-y-3">
        {activeTab === 'mpesa' && (
          <div className="space-y-3">
            {registeredMpesa.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Smartphone className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                        {m.phoneNumber}
                      </span>
                      {m.isDefault && (
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-slate-600 dark:text-slate-300 font-medium">
                          Primary
                        </span>
                      )}
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified</span>
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {m.label} · Safaricom STK Push Enabled · Till: 1878889 (Store: 1411049)
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenDeposit}
                    className="py-1 px-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg hover:bg-emerald-100 transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Deposit</span>
                  </button>
                  {registeredMpesa.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMpesaNumber(m.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                      title="Remove phone number"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {/* Instant STK Push Trigger Form */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider mb-3">
                Send Live STK Push from Linked Lines
              </h4>
              <MpesaStkPushForm defaultPhone={registeredMpesa[0]?.phoneNumber.replace(/\s+/g, '')} />
            </div>
          </div>
        )}

        {activeTab === 'bank' && (
          <div className="space-y-3">
            {registeredBanks.map((b) => (
              <div
                key={b.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white">
                        {b.bankName}
                      </span>
                      {b.isDefault && (
                        <span className="text-[10px] bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded text-slate-600 dark:text-slate-300 font-medium">
                          Primary ACH
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      Acc: {b.accountNumber} · Routing: {b.routingCode} · {b.accountHolder}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenDeposit}
                    className="py-1 px-2.5 text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 rounded-lg hover:bg-blue-100 transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Deposit</span>
                  </button>
                  {registeredBanks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeBankAccount(b.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                      title="Remove bank account"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'card' && (
          <div className="space-y-3">
            {registeredCards.map((c) => (
              <div
                key={c.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white uppercase">
                        {c.brand} •••• {c.last4}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 font-mono">
                      Exp: {c.expiryMonth}/{c.expiryYear} · {c.cardholderName}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenDeposit}
                    className="py-1 px-2.5 text-xs font-medium text-indigo-700 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 rounded-lg hover:bg-indigo-100 transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Deposit</span>
                  </button>
                  {registeredCards.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeCard(c.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                      title="Remove card"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'wallet' && (
          <div className="space-y-3">
            {registeredWallets.map((w) => (
              <div
                key={w.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900 dark:text-white capitalize">
                        {w.provider.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">{w.emailOrId}</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenDeposit}
                    className="py-1 px-2.5 text-xs font-medium text-purple-700 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 rounded-lg hover:bg-purple-100 transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Deposit</span>
                  </button>
                  {registeredWallets.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeWallet(w.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                      title="Remove wallet"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
