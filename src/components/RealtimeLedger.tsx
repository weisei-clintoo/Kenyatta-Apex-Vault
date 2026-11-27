import React, { useState, useMemo } from 'react';
import {
  Search,
  Download,
  Smartphone,
  Building2,
  CreditCard,
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  ShieldCheck,
  Receipt,
  RotateCcw,
  Store,
  Lock,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { Transaction, PaymentChannel } from '../types/banking';
import { formatCurrency, formatDateTime } from '../utils/formatters';

interface RealtimeLedgerProps {
  onSelectTransaction: (tx: Transaction) => void;
  onOpenDeposit: () => void;
  onRequestBalancePin?: () => void;
}

export const RealtimeLedger: React.FC<RealtimeLedgerProps> = ({
  onSelectTransaction,
  onOpenDeposit,
  onRequestBalancePin,
}) => {
  const { transactions, activeCurrency, isBalanceUnlocked } = useBanking();
  const [filterType, setFilterType] = useState<'all' | 'deposit' | 'withdrawal' | 'transfer'>('all');
  const [filterChannel, setFilterChannel] = useState<'all' | PaymentChannel>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      // Type filter
      if (filterType !== 'all' && tx.type !== filterType) return false;
      // Channel filter
      if (filterChannel !== 'all' && tx.channel !== filterChannel) return false;
      // Search text
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRef = tx.referenceCode.toLowerCase().includes(q);
        const matchesSource = tx.source.toLowerCase().includes(q);
        const matchesDest = tx.destination.toLowerCase().includes(q);
        const matchesNotes = (tx.notes || '').toLowerCase().includes(q);
        const matchesAmount = tx.grossAmount.toString().includes(q);
        if (!matchesRef && !matchesSource && !matchesDest && !matchesNotes && !matchesAmount) {
          return false;
        }
      }
      return true;
    });
  }, [transactions, filterType, filterChannel, searchQuery]);

  // Export CSV Statement
  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) return;

    const headers = [
      'Transaction ID',
      'Reference Code',
      'Timestamp',
      'Type',
      'Channel',
      'Channel Details',
      'Gross Amount',
      'Fee',
      'Net Amount',
      'Currency',
      'Balance After',
      'Source',
      'Destination',
      'Status',
      '2FA Verified',
    ];

    const rows = filteredTransactions.map((tx) => [
      tx.id,
      tx.referenceCode,
      tx.timestamp,
      tx.type,
      tx.channel,
      `"${tx.channelDetails}"`,
      tx.grossAmount,
      tx.fee,
      tx.netAmount,
      tx.currency,
      tx.balanceAfter,
      `"${tx.source}"`,
      `"${tx.destination}"`,
      tx.status,
      tx.twoFactorVerified ? 'Yes' : 'No',
    ]);

    const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Apex_Vault_Statement_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getChannelIcon = (channel: PaymentChannel) => {
    switch (channel) {
      case 'mpesa':
        return <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'till':
        return <Store className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />;
      case 'bank':
        return <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
      case 'card':
        return <CreditCard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />;
      case 'wallet':
        return <Wallet className="w-4 h-4 text-purple-600 dark:text-purple-400" />;
      default:
        return <ArrowLeftRight className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      {/* Ledger Header Controls */}
      <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Real-Time Audit Ledger
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
              {filteredTransactions.length} {filteredTransactions.length === 1 ? 'Record' : 'Records'}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Synchronized double-entry transaction record with 2FA cryptographic receipts
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by ref, source, or amount..."
              className="text-xs pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 w-48 sm:w-64"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredTransactions.length === 0}
            className="text-xs font-medium py-1.5 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Channel Selector */}
      <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Type tabs */}
        <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800">
          {(['all', 'deposit', 'withdrawal', 'transfer'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilterType(t)}
              className={`px-3 py-1 rounded-md capitalize font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterType === t
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t === 'all' ? 'All Transactions' : t + 's'}
            </button>
          ))}
        </div>

        {/* Channel Dropdown Filter */}
        <div className="flex items-center gap-2">
          <span className="text-slate-500 dark:text-slate-400">Channel:</span>
          <select
            value={filterChannel}
            onChange={(e) => setFilterChannel(e.target.value as 'all' | PaymentChannel)}
            className="text-xs py-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none"
          >
            <option value="all">All Channels</option>
            <option value="mpesa">Safaricom M-Pesa</option>
            <option value="till">M-Pesa Till (1878889)</option>
            <option value="bank">Bank Clearing</option>
            <option value="card">Credit / Debit Card</option>
            <option value="wallet">Digital Wallet</option>
            <option value="internal">Internal Vault</option>
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-x-auto">
        {filteredTransactions.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
              <RotateCcw className="w-6 h-6" />
            </div>
            <div className="max-w-md mx-auto">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {transactions.length === 0
                  ? 'Ledger Ready · Starting Balance KES 0.00'
                  : 'No Matching Transactions'}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {transactions.length === 0
                  ? 'Your account is primed with zero balance. Start by depositing funds via Safaricom M-Pesa, Bank, or Card to see real-time updates and push notifications.'
                  : 'Try adjusting your search terms or filter criteria to find the transaction you are looking for.'}
              </p>
            </div>
            {transactions.length === 0 && (
              <button
                type="button"
                onClick={onOpenDeposit}
                className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Make First Deposit</span>
              </button>
            )}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider bg-slate-50/50 dark:bg-slate-800/20">
                <th className="py-3 px-4">Transaction / Ref</th>
                <th className="py-3 px-4">Channel & Source</th>
                <th className="py-3 px-4">Date & Time</th>
                <th className="py-3 px-4 text-right">Gross Amount</th>
                <th className="py-3 px-4 text-right">Fee</th>
                <th className="py-3 px-4 text-right">Net Amount</th>
                <th className="py-3 px-4 text-right">Reconciled Balance</th>
                <th className="py-3 px-4 text-center">Security (2FA)</th>
                <th className="py-3 px-4 text-center">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredTransactions.map((tx) => {
                const isDeposit = tx.type === 'deposit';
                const isWithdrawal = tx.type === 'withdrawal';

                return (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    {/* Ref and type */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                            isDeposit
                              ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400'
                              : isWithdrawal
                              ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400'
                              : 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400'
                          }`}
                        >
                          {isDeposit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : isWithdrawal ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowLeftRight className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="font-mono font-bold text-slate-900 dark:text-white">
                            {tx.referenceCode}
                          </div>
                          <div className="text-[11px] text-slate-500 capitalize">{tx.type}</div>
                        </div>
                      </div>
                    </td>

                    {/* Channel */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {getChannelIcon(tx.channel)}
                        <div>
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {tx.channel === 'mpesa'
                              ? 'Safaricom M-Pesa'
                              : tx.channel === 'till'
                              ? `M-Pesa Till · ${tx.channelDetails || '1878889'}`
                              : tx.channel === 'bank'
                              ? tx.channelDetails || 'Bank Clearing'
                              : tx.channel.toUpperCase()}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            {(tx.channel === 'bank' || tx.channel === 'till') &&
                            (tx.type === 'transfer' || tx.type === 'withdrawal')
                              ? tx.destination
                              : tx.source}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Date */}
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap font-mono text-[11px]">
                      {formatDateTime(tx.timestamp)}
                    </td>

                    {/* Gross */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {isDeposit ? '+' : isWithdrawal ? '-' : ''}
                      {formatCurrency(tx.grossAmount, tx.currency)}
                    </td>

                    {/* Fee */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[11px]">
                      {tx.fee === 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          0.00
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatCurrency(tx.fee, tx.currency)}
                        </span>
                      )}
                    </td>

                    {/* Net */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold">
                      <span
                        className={
                          isDeposit
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : isWithdrawal
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-800 dark:text-slate-200'
                        }
                      >
                        {isDeposit ? '+' : isWithdrawal ? '-' : ''}
                        {formatCurrency(tx.netAmount, tx.currency)}
                      </span>
                    </td>

                    {/* Balance After */}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {isBalanceUnlocked ? (
                        formatCurrency(tx.balanceAfter, tx.currency)
                      ) : (
                        <button
                          type="button"
                          onClick={onRequestBalancePin}
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                          title="Enter PIN to reveal balance"
                        >
                          <Lock className="w-3 h-3" />
                          <span>••••••</span>
                        </button>
                      )}
                    </td>

                    {/* 2FA Badge */}
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verified</span>
                      </span>
                    </td>

                    {/* Voucher button */}
                    <td className="py-3 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => onSelectTransaction(tx)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="View Official Receipt Voucher"
                      >
                        <Receipt className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
