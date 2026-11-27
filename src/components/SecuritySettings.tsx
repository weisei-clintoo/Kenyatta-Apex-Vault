import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Smartphone,
  KeyRound,
  Bell,
  Volume2,
  CheckCircle2,
  Save,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';
import { sendBrowserPushNotification, playNotificationChime } from '../utils/soundAndPush';

export const SecuritySettings: React.FC = () => {
  const { securityConfig, updateSecurityConfig, registeredMpesa, primaryMpesaPhone, setPrimaryMpesaPhone } = useBanking();

  const [requireTwoFactor, setRequireTwoFactor] = useState(securityConfig.requireTwoFactor);
  const [preferredMethod, setPreferredMethod] = useState(securityConfig.preferredTwoFactor);
  const [phone, setPhone] = useState(primaryMpesaPhone || securityConfig.registeredPhone);
  const [pin, setPin] = useState(securityConfig.transactionPin);
  const [soundAlerts, setSoundAlerts] = useState(securityConfig.soundAlerts);
  const [browserNotifications, setBrowserNotifications] = useState(securityConfig.browserNotifications);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = phone.trim();
    if (cleanPhone) {
      setPrimaryMpesaPhone(cleanPhone);
    }
    updateSecurityConfig({
      requireTwoFactor,
      preferredTwoFactor: preferredMethod,
      registeredPhone: cleanPhone,
      transactionPin: pin.trim() || '1234',
      soundAlerts,
      browserNotifications,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleTestAudio = () => {
    playNotificationChime('deposit');
  };

  const handleTestBrowserPush = async () => {
    const success = await sendBrowserPushNotification(
      'Kenyatta & Apex Vault Security',
      'Test push notification active! Real-time deposit and withdrawal alerts will appear instantly.'
    );
    if (!success) {
      alert('Browser notifications require permission. If in an embedded frame, in-app push alerts will trigger automatically.');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
      <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Security & Two-Factor Authentication (2FA)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure transaction authorization, cryptographic PIN, and push notification preferences
          </p>
        </div>
        {savedSuccess && (
          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5 animate-fade-in">
            <CheckCircle2 className="w-4 h-4" />
            <span>Preferences Saved</span>
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="p-6 space-y-6">
        {/* 1. Mandatory 2FA Toggle */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Require 2FA for Every Transaction
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Every deposit, withdrawal, and transfer requires explicit secondary cryptographic verification.
              </div>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={requireTwoFactor}
              onChange={(e) => setRequireTwoFactor(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {/* 2. Preferred 2FA Channel */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Primary Two-Factor Method
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setPreferredMethod('sms_otp')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                preferredMethod === 'sms_otp'
                  ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-900 dark:text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {preferredMethod === 'sms_otp' && (
                  <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-semibold">
                    Selected
                  </span>
                )}
              </div>
              <div className="mt-3">
                <div className="text-xs font-bold">SMS / STK OTP</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Instant 6-digit code or Safaricom STK prompt
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPreferredMethod('pin')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                preferredMethod === 'pin'
                  ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-900 dark:text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {preferredMethod === 'pin' && (
                  <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-semibold">
                    Selected
                  </span>
                )}
              </div>
              <div className="mt-3">
                <div className="text-xs font-bold">4-Digit Security PIN</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Static secret vault code (Default: 1234)
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPreferredMethod('authenticator')}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                preferredMethod === 'authenticator'
                  ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20 text-slate-900 dark:text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between">
                <KeyRound className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                {preferredMethod === 'authenticator' && (
                  <span className="text-[10px] bg-emerald-600 text-white px-1.5 py-0.5 rounded font-semibold">
                    Selected
                  </span>
                )}
              </div>
              <div className="mt-3">
                <div className="text-xs font-bold">Authenticator App</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Time-based rolling TOTP verification
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* 3. Credentials Configuration */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Registered Phone for 2FA SMS
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full text-xs py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
              placeholder="+254 7XX XXX XXX"
              required
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Used to dispatch instantaneous 2FA authorization codes.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              4-Digit Security PIN
            </label>
            <input
              type="password"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              className="w-full text-xs py-2.5 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono tracking-widest"
              placeholder="1234"
              required
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Secret transaction approval PIN (Current: {pin}).
            </p>
          </div>
        </div>

        {/* 4. Alert & Notification Preferences */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
          <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
            Push Notifications & Sound Alerts
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Audio Chime on Transactions
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Web Audio confirmation chime
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestAudio}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Test
                </button>
                <input
                  type="checkbox"
                  checked={soundAlerts}
                  onChange={(e) => setSoundAlerts(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    OS Push Notifications
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Browser notification alerts
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestBrowserPush}
                  className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Test
                </button>
                <input
                  type="checkbox"
                  checked={browserNotifications}
                  onChange={(e) => setBrowserNotifications(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Submit */}
        <div className="pt-2">
          <button
            type="submit"
            className="py-2.5 px-5 rounded-xl bg-slate-900 text-white dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-500 text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Save className="w-4 h-4" />
            <span>Save Security Preferences</span>
          </button>
        </div>
      </form>
    </div>
  );
};
