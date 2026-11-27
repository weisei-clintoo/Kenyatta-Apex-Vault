import React, { useState, useEffect } from 'react';
import {
  BankingProvider,
  useBanking,
} from './context/BankingContext';
import { Navbar } from './components/Navbar';
import { AccountsOverview } from './components/AccountsOverview';
import { RealtimeLedger } from './components/RealtimeLedger';
import { PaymentMethodsManager } from './components/PaymentMethodsManager';
import { SecuritySettings } from './components/SecuritySettings';
import { DepositModal } from './components/DepositModal';
import { WithdrawModal } from './components/WithdrawModal';
import { TransferModal } from './components/TransferModal';
import { ReceiptModal } from './components/ReceiptModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import { ToastAlert } from './components/ToastAlert';
import { MpesaStkPushForm } from './components/MpesaStkPushForm';
import { RegisteredPhoneManagerModal } from './components/RegisteredPhoneManagerModal';
import { BalancePinModal } from './components/BalancePinModal';
import { TransactionSuccessModal } from './components/TransactionSuccessModal';
import { UssdConsole } from './components/UssdConsole';
import { SafaricomUtilityFloatCard } from './components/SafaricomUtilityFloatCard';
import {
  LayoutDashboard,
  ReceiptText,
  CreditCard,
  ShieldCheck,
  Smartphone,
  Building2,
  Lock,
  Zap,
  MessageSquareText,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  PhoneCall,
} from 'lucide-react';

function BankingApp() {
  const { transactions, primaryMpesaPhone, sendTestLiveSms } = useBanking();
  const [currentView, setCurrentView] = useState<'overview' | 'stkpush' | 'ussd' | 'ledger' | 'methods' | 'security'>('overview');

  // Modals
  const [isDepositOpen, setIsDepositOpen] = useState(false);
  const [isWithdrawOpen, setIsWithdrawOpen] = useState(false);
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [isNotifDrawerOpen, setIsNotifDrawerOpen] = useState(false);
  const [isPhoneManagerOpen, setIsPhoneManagerOpen] = useState(false);
  const [isBalancePinOpen, setIsBalancePinOpen] = useState(false);
  const [balancePinAccountId, setBalancePinAccountId] = useState<string | null>(null);
  const [successTxId, setSuccessTxId] = useState<string | null>(null);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Real-Time Live SMS state for the default registered handset banner
  const [smsGatewayInfo, setSmsGatewayInfo] = useState<{
    configured: boolean;
    provider: string | null;
    environment: 'sandbox' | 'production' | null;
  }>({ configured: false, provider: null, environment: null });
  const [isSendingPushSms, setIsSendingPushSms] = useState(false);
  const [lastPushSmsResult, setLastPushSmsResult] = useState<{
    success: boolean;
    phone: string;
    referenceCode?: string;
    messageId?: string;
    statusCode?: number;
    deliveryStatus?: string;
    provider?: string;
    environment?: 'sandbox' | 'production';
    cost?: string;
    detail?: string;
    timestamp?: string;
    error?: string;
  } | null>(null);
  const [recentSmsLogs, setRecentSmsLogs] = useState<
    Array<{
      id: string;
      phone: string;
      messageId?: string;
      statusCode?: number;
      deliveryStatus: string;
      dlrStatus?: string;
      cost?: string;
      sent: boolean;
      kind?: string;
      referenceCode?: string;
      timestamp: string;
    }>
  >([]);
  const [showSmsLogs, setShowSmsLogs] = useState(false);

  const refreshSmsStatusAndLogs = () => {
    fetch('/api/mpesa/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (!s) return;
        setSmsGatewayInfo({
          configured: Boolean(s.smsConfigured),
          provider: s.smsProvider || null,
          environment: s.smsEnvironment || null,
        });
      })
      .catch(() => {
        // ignore status probe failures
      });
    fetch('/api/sms/logs')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.logs && Array.isArray(data.logs)) {
          setRecentSmsLogs(data.logs.slice(0, 6));
        }
      })
      .catch(() => {
        // ignore log fetch failures
      });
  };

  useEffect(() => {
    refreshSmsStatusAndLogs();
  }, []);

  const handleTestLiveSms = async () => {
    if (isSendingPushSms) return;
    setIsSendingPushSms(true);
    setLastPushSmsResult(null);
    const result = await sendTestLiveSms();
    setLastPushSmsResult({
      success: result.success,
      phone: result.phone,
      referenceCode: result.referenceCode,
      messageId: result.messageId,
      statusCode: result.statusCode,
      deliveryStatus: result.deliveryStatus,
      provider: result.provider,
      environment: result.environment,
      cost: result.cost,
      detail: result.detail,
      timestamp: result.timestamp,
      error: result.error,
    });
    setIsSendingPushSms(false);
    refreshSmsStatusAndLogs();
  };

  const selectedTx = selectedTxId
    ? transactions.find((t) => t.id === selectedTxId) ?? null
    : null;

  const successTx = successTxId
    ? transactions.find((t) => t.id === successTxId) ?? null
    : null;

  const handleTxReceiptById = (txId: string) => {
    setSuccessTxId(null);
    setSelectedTxId(txId);
  };

  const handleTxCompletedPopup = (txId: string) => {
    setSelectedTxId(null);
    setSuccessTxId(txId);
  };

  const handleOpenBalancePin = (accountId?: string) => {
    setBalancePinAccountId(accountId || null);
    setIsBalancePinOpen(true);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors antialiased">
      {/* Top Bar (Complies with Top Bar Contract) */}
      <Navbar
        currentView={currentView}
        setCurrentView={setCurrentView}
        onOpenDeposit={() => setIsDepositOpen(true)}
        onOpenNotifications={() => setIsNotifDrawerOpen(true)}
        onOpenPhoneManager={() => setIsPhoneManagerOpen(true)}
        onOpenBalanceCheck={() => handleOpenBalancePin()}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Persistent STK Push & Real-Time SMS Handset Registration Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#008542] text-white flex items-center justify-center font-black text-sm shrink-0">
                M
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Registered Handset:
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    {primaryMpesaPhone || 'Not Configured'}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Till 1878889 · Store 1411049
                  </span>
                  {smsGatewayInfo.configured && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        SMS: {smsGatewayInfo.provider} (
                        {smsGatewayInfo.environment === 'sandbox' ? 'Sandbox' : 'Live'})
                      </span>
                    </>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  STK Push prompts and transaction confirmation SMS alerts route to this default mobile line.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleTestLiveSms}
                disabled={isSendingPushSms || !primaryMpesaPhone}
                className="py-2 px-3 text-xs font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-300 dark:border-emerald-700 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {isSendingPushSms ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <MessageSquareText className="w-3.5 h-3.5" />
                    <span>TEST LIVE SMS</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsPhoneManagerOpen(true)}
                className="py-2 px-3 text-xs font-bold text-white bg-[#008542] hover:bg-[#007038] rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Change Number</span>
              </button>
            </div>
          </div>

          {lastPushSmsResult && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-start justify-between gap-3 ${
                lastPushSmsResult.success
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              }`}
            >
              <div className="flex items-start gap-2.5 flex-1 min-w-0">
                {lastPushSmsResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="font-bold">
                    {lastPushSmsResult.success
                      ? `Live SMS Dispatched to ${lastPushSmsResult.phone} via ${
                          lastPushSmsResult.provider || "Africa's Talking"
                        } (${lastPushSmsResult.environment || 'production'})`
                      : `Live SMS Not Delivered to ${lastPushSmsResult.phone} (${
                          lastPushSmsResult.deliveryStatus || 'Failed'
                        })`}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono opacity-95">
                    <span>
                      Message ID: <strong>{lastPushSmsResult.messageId || '—'}</strong>
                    </span>
                    <span>
                      Delivery Status:{' '}
                      <strong>
                        {lastPushSmsResult.deliveryStatus || (lastPushSmsResult.success ? 'Sent' : 'Failed')}
                        {lastPushSmsResult.statusCode ? ` (Code ${lastPushSmsResult.statusCode})` : ''}
                      </strong>
                    </span>
                    {lastPushSmsResult.cost && (
                      <span>
                        Cost: <strong>{lastPushSmsResult.cost}</strong>
                      </span>
                    )}
                  </div>
                  {(lastPushSmsResult.detail || lastPushSmsResult.error) && (
                    <div className="text-[11px] opacity-90">
                      {lastPushSmsResult.detail || lastPushSmsResult.error}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    refreshSmsStatusAndLogs();
                    setShowSmsLogs((prev) => !prev);
                  }}
                  className="text-[11px] font-semibold underline opacity-85 hover:opacity-100 cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{showSmsLogs ? 'Hide Log' : 'Delivery Log'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLastPushSmsResult(null)}
                  className="text-[11px] font-semibold opacity-70 hover:opacity-100 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {showSmsLogs && recentSmsLogs.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between font-bold text-slate-700 dark:text-slate-300">
                <span>Recent Africa&apos;s Talking SMS Dispatch Log</span>
                <button
                  type="button"
                  onClick={refreshSmsStatusAndLogs}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh Status</span>
                </button>
              </div>
              <div className="space-y-1">
                {recentSmsLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-1 border-b border-slate-200/70 dark:border-slate-700/60 last:border-b-0 font-mono"
                  >
                    <span className="text-slate-800 dark:text-slate-200">
                      {log.phone} · {log.referenceCode || log.kind || 'SMS'}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      ID: {log.messageId || '—'}
                    </span>
                    <span
                      className={`font-bold ${
                        log.sent ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {log.dlrStatus || log.deliveryStatus}
                      {log.cost ? ` · ${log.cost}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        {/* Mobile View Switcher Tabs */}
        <div className="md:hidden flex items-center gap-1 p-1 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold overflow-x-auto">
          <button
            type="button"
            onClick={() => setCurrentView('overview')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'overview'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('stkpush')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'stkpush'
                ? 'bg-[#008542] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-500" />
            <span>STK Push</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('ussd')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'ussd'
                ? 'bg-[#008542] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>USSD</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('ledger')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'ledger'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>Ledger</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('methods')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'methods'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Channels</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentView('security')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
              currentView === 'security'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>2FA</span>
          </button>
        </div>

        {/* View Routing */}
        {currentView === 'overview' && (
          <div className="space-y-8 animate-fade-in">
            {/* Accounts Overview & Balances */}
            <AccountsOverview
              onOpenDeposit={() => setIsDepositOpen(true)}
              onOpenWithdraw={() => setIsWithdrawOpen(true)}
              onOpenTransfer={() => setIsTransferOpen(true)}
              onOpenBalanceCheck={handleOpenBalancePin}
            />

            {/* Live Safaricom Organization Utility Float (Daraja Account Balance API) */}
            <SafaricomUtilityFloatCard />

            {/* M-PESA STK Push Quick Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
              <div className="lg:col-span-2">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Live Account Transactions
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCurrentView('ledger')}
                    className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    View Full Audit Log →
                  </button>
                </div>
                <RealtimeLedger
                  onSelectTransaction={(tx) => setSelectedTxId(tx.id)}
                  onOpenDeposit={() => setIsDepositOpen(true)}
                  onRequestBalancePin={() => handleOpenBalancePin()}
                />
              </div>

              {/* Instant M-PESA STK Push Form Card */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-emerald-600" />
                    <span>Instant M-Pesa Top-up</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCurrentView('stkpush')}
                    className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    Full View →
                  </button>
                </div>
                <MpesaStkPushForm onSuccessTx={handleTxCompletedPopup} />
              </div>
            </div>
          </div>
        )}

        {/* Dedicated STK Push View */}
        {currentView === 'stkpush' && (
          <div className="animate-fade-in max-w-2xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#008542] dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                Safaricom Daraja Lipa Na M-Pesa Online
              </span>
              <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                M-PESA STK Push Deposit
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
                Trigger real-time STK Push prompts directly to any Safaricom mobile handset using M-Pesa Buy Goods Till <strong>1878889</strong> (Store <strong>1411049</strong>). Enter your phone number and amount below.
              </p>
            </div>

            <MpesaStkPushForm onSuccessTx={handleTxCompletedPopup} />
          </div>
        )}

        {currentView === 'ussd' && (
          <div className="animate-fade-in">
            <UssdConsole />
          </div>
        )}

        {currentView === 'ledger' && (
          <div className="animate-fade-in space-y-4">
            <RealtimeLedger
              onSelectTransaction={(tx) => setSelectedTxId(tx.id)}
              onOpenDeposit={() => setIsDepositOpen(true)}
              onRequestBalancePin={() => handleOpenBalancePin()}
            />
          </div>
        )}

        {currentView === 'methods' && (
          <div className="animate-fade-in space-y-4">
            <PaymentMethodsManager onOpenDeposit={() => setIsDepositOpen(true)} />
          </div>
        )}

        {currentView === 'security' && (
          <div className="animate-fade-in space-y-4">
            <SecuritySettings />
          </div>
        )}
      </main>

      {/* Floating Push Notification Toast */}
      <ToastAlert onSelectTxById={handleTxCompletedPopup} />

      {/* Modals */}
      <DepositModal
        isOpen={isDepositOpen}
        onClose={() => setIsDepositOpen(false)}
        onSuccessTx={handleTxCompletedPopup}
      />

      <WithdrawModal
        isOpen={isWithdrawOpen}
        onClose={() => setIsWithdrawOpen(false)}
        onOpenDeposit={() => setIsDepositOpen(true)}
        onSuccessTx={handleTxCompletedPopup}
      />

      <TransferModal
        isOpen={isTransferOpen}
        onClose={() => setIsTransferOpen(false)}
        onSuccessTx={handleTxCompletedPopup}
      />

      <TransactionSuccessModal
        transaction={successTx}
        onClose={() => setSuccessTxId(null)}
        onViewReceipt={handleTxReceiptById}
        onOpenBalancePin={() => handleOpenBalancePin()}
      />

      <BalancePinModal
        isOpen={isBalancePinOpen}
        onClose={() => setIsBalancePinOpen(false)}
        initialAccountId={balancePinAccountId}
      />

      <ReceiptModal
        transaction={selectedTx}
        onClose={() => setSelectedTxId(null)}
      />

      <NotificationDrawer
        isOpen={isNotifDrawerOpen}
        onClose={() => setIsNotifDrawerOpen(false)}
        onSelectTxById={handleTxCompletedPopup}
      />

      <RegisteredPhoneManagerModal
        isOpen={isPhoneManagerOpen}
        onClose={() => setIsPhoneManagerOpen(false)}
        onSendTestPush={() => {
          setIsPhoneManagerOpen(false);
          setIsDepositOpen(true);
        }}
      />

      {/* Clean FinTech Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Kenyatta & Apex Vault
            </span>
            <span aria-hidden="true">·</span>
            <span>Regulated Digital Banking & Real-Time Ledger</span>
          </div>

          <div className="flex items-center gap-4 text-[11px]">
            <span className="flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
              <span>Safaricom M-Pesa Integrated</span>
            </span>
            <span className="flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
              <span>Direct Bank Clearing</span>
            </span>
            <span className="flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              <span>256-Bit 2FA Protected</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <BankingProvider>
      <BankingApp />
    </BankingProvider>
  );
}
