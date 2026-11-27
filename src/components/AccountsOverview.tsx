import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ShieldCheck,
  RotateCcw,
  Smartphone,
  Lock,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { formatCurrency, formatKenyaSmsTimestamp } from '../utils/formatters';

interface AccountsOverviewProps {
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onOpenTransfer: () => void;
  onOpenBalanceCheck: (accountId?: string) => void;
}

export const AccountsOverview: React.FC<AccountsOverviewProps> = ({
  onOpenDeposit,
  onOpenWithdraw,
  onOpenTransfer,
  onOpenBalanceCheck,
}) => {
  const {
    accounts,
    transactions,
    activeCurrency,
    setActiveCurrency,
    resetAllBalancesToZero,
    registeredMpesa,
    isBalanceUnlocked,
    lastBalanceCheckAt,
    lockBalance,
    serverSyncStatus,
    serverSyncedAt,
    syncWithServerNow,
  } = useBanking();

  const totalVaultBalance = accounts.reduce((sum, acc) => sum + acc.balance, 0);

  // Calculate 24h inflow / outflow
  const depositsTotal = transactions
    .filter((tx) => tx.type === 'deposit')
    .reduce((sum, tx) => sum + tx.netAmount, 0);
  const withdrawalsTotal = transactions
    .filter((tx) => tx.type === 'withdrawal')
    .reduce((sum, tx) => sum + tx.grossAmount, 0);

  const maskedBalance = activeCurrency === 'KES' ? 'KES ••••••' : '$••••••';

  return (
    <div className="space-y-6">
      {/* Hero Balance & Quick Action Control Card */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 shadow-xl relative overflow-hidden border border-slate-800">
        {/* Subtle background glow */}
        <div className="absolute -right-20 -top-20 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-20 -bottom-20 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Consolidated Vault Liquidity
              </span>
              <div className="flex items-center gap-1 bg-slate-800/80 p-0.5 rounded-lg border border-slate-700/60 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveCurrency('KES')}
                  className={`px-2.5 py-0.5 rounded-md font-mono font-medium transition-colors cursor-pointer ${
                    activeCurrency === 'KES'
                      ? 'bg-emerald-600 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  KES
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCurrency('USD')}
                  className={`px-2.5 py-0.5 rounded-md font-mono font-medium transition-colors cursor-pointer ${
                    activeCurrency === 'USD'
                      ? 'bg-emerald-600 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  USD
                </button>
              </div>

              {isBalanceUnlocked ? (
                <button
                  type="button"
                  onClick={lockBalance}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 text-[11px] font-semibold transition-colors cursor-pointer"
                  title="Hide balances again"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Hide Balance</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-[11px] font-semibold">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>PIN Protected</span>
                </span>
              )}
            </div>

            {/* Total balance number or PIN-protected mask */}
            <div className="mt-2.5 flex flex-wrap items-center gap-4">
              {isBalanceUnlocked ? (
                <div className="text-3xl sm:text-4xl font-black font-mono tracking-tight text-white tabular-nums">
                  {formatCurrency(totalVaultBalance, activeCurrency)}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-2xl sm:text-3xl font-black font-mono tracking-widest text-slate-300 tabular-nums select-none">
                    {maskedBalance}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenBalanceCheck()}
                    className="py-2 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs shadow-md flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Check Balance (Enter PIN)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Real-time sync kicker */}
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isBalanceUnlocked && lastBalanceCheckAt
                    ? `Balance Unlocked · Verified ${formatKenyaSmsTimestamp(lastBalanceCheckAt)}`
                    : '2FA & PIN Protected Balance · Enter PIN to Check'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>{accounts.length} Registered Accounts Active</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-300">
                Default M-Pesa: {registeredMpesa[0]?.phoneNumber || '+254797736534'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isBalanceUnlocked && (
              <button
                type="button"
                onClick={() => onOpenBalanceCheck()}
                className="py-2.5 px-3.5 text-xs font-semibold text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-700/60 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title="Re-verify PIN and send balance SMS"
              >
                <Eye className="w-4 h-4" />
                <span>Refresh Balance SMS</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenDeposit}
              className="py-2.5 px-4 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowDownLeft className="w-4 h-4 text-slate-950" />
              <span>Deposit Funds</span>
            </button>

            <button
              type="button"
              onClick={onOpenWithdraw}
              className="py-2.5 px-4 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" />
              <span>Withdraw</span>
            </button>

            <button
              type="button"
              onClick={onOpenTransfer}
              className="py-2.5 px-4 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeftRight className="w-4 h-4" />
              <span>Transfer</span>
            </button>

            <button
              type="button"
              onClick={resetAllBalancesToZero}
              title="Reset all balances to 0.00 for testing"
              className="p-2.5 text-slate-400 hover:text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-all cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Inflow/Outflow stats bar */}
        <div className="mt-8 pt-6 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-400">Total Deposits Inflow</div>
            <div className="text-sm font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
              {isBalanceUnlocked ? `+${formatCurrency(depositsTotal, activeCurrency)}` : '••••••'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Total Withdrawals Outflow</div>
            <div className="text-sm font-bold font-mono text-slate-300 tabular-nums mt-0.5">
              {isBalanceUnlocked ? `-${formatCurrency(withdrawalsTotal, activeCurrency)}` : '••••••'}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Server Sync Status</div>
            <div className="text-sm font-semibold text-emerald-400 mt-0.5 flex items-center gap-1.5">
              <span>
                {serverSyncStatus === 'syncing'
                  ? 'Syncing...'
                  : serverSyncStatus === 'error'
                  ? 'Sync Retry Needed'
                  : `Server Synced (${transactions.length} txns)`}
              </span>
              <button
                type="button"
                onClick={() => void syncWithServerNow()}
                title={
                  serverSyncedAt
                    ? `Last synced ${formatKenyaSmsTimestamp(serverSyncedAt)} — click to sync browser & server`
                    : 'Sync browser balance with server now'
                }
                className="p-1 rounded-md hover:bg-slate-800 text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${serverSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </div>
          <div>
            <div className="text-slate-400">M-Pesa Gateway</div>
            <div className="text-sm font-semibold text-slate-200 mt-0.5 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              <span>Till: 1878889 (Store 1411049)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Individual Registered Accounts Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {accounts.map((acc) => (
          <div
            key={acc.id}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono text-slate-500 uppercase">
                  {acc.type}
                </span>
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                  {!isBalanceUnlocked && <Lock className="w-3 h-3 text-amber-500" />}
                  <span>Active</span>
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-1">
                {acc.name}
              </h4>
              <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                {acc.accountNumber}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2">
                {acc.description}
              </p>
            </div>

            <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between gap-2">
              <div>
                <span className="text-[11px] text-slate-400">
                  {isBalanceUnlocked ? 'Available Balance' : 'Balance (PIN Required)'}
                </span>
                {isBalanceUnlocked ? (
                  <div className="text-xl font-bold font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(acc.balance, acc.currency)}
                  </div>
                ) : (
                  <div className="text-lg font-bold font-mono tracking-widest text-slate-500 dark:text-slate-400 tabular-nums select-none">
                    {acc.currency} ••••••
                  </div>
                )}
              </div>

              {isBalanceUnlocked ? (
                <button
                  type="button"
                  onClick={onOpenDeposit}
                  className="py-1 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  + Top-up
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenBalanceCheck(acc.id)}
                  className="py-1.5 px-2.5 text-xs font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/60 rounded-lg transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Check PIN</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

