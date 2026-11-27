import React from 'react';
import { ArrowDownLeft, Bell, Smartphone, KeyRound, EyeOff } from 'lucide-react';
import { useBanking } from '../context/BankingContext';

interface NavbarProps {
  currentView: 'overview' | 'stkpush' | 'ussd' | 'ledger' | 'methods' | 'security';
  setCurrentView: (view: 'overview' | 'stkpush' | 'ussd' | 'ledger' | 'methods' | 'security') => void;
  onOpenDeposit: () => void;
  onOpenNotifications: () => void;
  onOpenPhoneManager: () => void;
  onOpenBalanceCheck: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentView,
  setCurrentView,
  onOpenDeposit,
  onOpenNotifications,
  onOpenPhoneManager,
  onOpenBalanceCheck,
}) => {
  const { notifications, primaryMpesaPhone, isBalanceUnlocked, lockBalance } = useBanking();
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-4">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setCurrentView('overview')}
          className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          Apex Vault
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => setCurrentView('overview')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'overview'
                ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Overview
          </button>

          <button
            type="button"
            onClick={() => setCurrentView('stkpush')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'stkpush'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400 font-bold'
                : 'border-transparent hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            STK Push
          </button>

          <button
            type="button"
            onClick={() => setCurrentView('ussd')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'ussd'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400 font-bold'
                : 'border-transparent hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            USSD
          </button>

          <button
            type="button"
            onClick={() => setCurrentView('ledger')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'ledger'
                ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Ledger
          </button>

          <button
            type="button"
            onClick={() => setCurrentView('methods')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'methods'
                ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Channels
          </button>

          <button
            type="button"
            onClick={() => setCurrentView('security')}
            className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b-2 ${
              currentView === 'security'
                ? 'border-slate-900 dark:border-white text-slate-900 dark:text-white'
                : 'border-transparent hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Security
          </button>
        </nav>

        {/* Zone 3: Compact controls & primary action */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPhoneManager}
            className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-mono font-semibold hover:border-emerald-500 transition-colors cursor-pointer whitespace-nowrap"
            title="Register or change default Safaricom phone number"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
            <span>{primaryMpesaPhone || 'Register Phone'}</span>
          </button>

          <button
            type="button"
            onClick={isBalanceUnlocked ? lockBalance : onOpenBalanceCheck}
            className={`p-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${
              isBalanceUnlocked
                ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                : 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50'
            }`}
            title={
              isBalanceUnlocked
                ? 'Balances visible — click to hide balances'
                : 'Check Account Balance (Enter PIN)'
            }
          >
            {isBalanceUnlocked ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <KeyRound className="w-4 h-4" />
            )}
            <span className="hidden xl:inline">
              {isBalanceUnlocked ? 'Hide Bal' : 'Check Bal'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenNotifications}
            className="p-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors relative cursor-pointer"
            title="SMS & System Notifications"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-500" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenDeposit}
            className="px-3 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowDownLeft className="w-3.5 h-3.5" />
            <span>Deposit</span>
          </button>
        </div>
      </div>
    </header>
  );
};
