import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  CheckCircle2,
  X,
  Save,
  ShieldCheck,
  Send,
  AlertCircle,
  MessageSquareText,
  Loader2,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';

interface RegisteredPhoneManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendTestPush?: (phone: string) => void;
}

export const RegisteredPhoneManagerModal: React.FC<RegisteredPhoneManagerModalProps> = ({
  isOpen,
  onClose,
  onSendTestPush,
}) => {
  const {
    primaryMpesaPhone,
    setPrimaryMpesaPhone,
    registeredMpesa,
    smsSenderId,
    setSmsSenderId,
    sendPushSmsToDefaultNumber,
    sendTestLiveSms,
  } = useBanking();

  const [phoneInput, setPhoneInput] = useState(primaryMpesaPhone || '+254797736534');
  const [labelInput, setLabelInput] = useState('My Safaricom Handset');
  const [senderIdInput, setSenderIdInput] = useState(smsSenderId || '');
  const [sendSmsOnSave, setSendSmsOnSave] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [smsStatusMsg, setSmsStatusMsg] = useState<{
    success: boolean;
    text: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && primaryMpesaPhone) {
      setPhoneInput(primaryMpesaPhone);
      setSenderIdInput(smsSenderId || '');
      setError(null);
      setIsSaved(false);
      setSmsStatusMsg(null);
    }
  }, [isOpen, primaryMpesaPhone, smsSenderId]);

  if (!isOpen) return null;

  const normalizeSafaricom = (raw: string) => {
    let cleaned = raw.replace(/\D/g, '');
    if (cleaned.startsWith('2540')) cleaned = '254' + cleaned.slice(4);
    else if (cleaned.startsWith('0')) cleaned = '254' + cleaned.slice(1);
    else if (cleaned.startsWith('7') || cleaned.startsWith('1')) cleaned = '254' + cleaned;
    return cleaned;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSmsStatusMsg(null);

    const normalized = normalizeSafaricom(phoneInput);
    if (!/^254[71]\d{8}$/.test(normalized)) {
      setError(
        'Please enter a valid Safaricom phone number (e.g. 07XXXXXXXX, 01XXXXXXXX, or 2547XXXXXXXX).'
      );
      return;
    }

    setIsSaving(true);
    const trimmedPhone = phoneInput.trim();
    setSmsSenderId(senderIdInput.trim());
    setPrimaryMpesaPhone(trimmedPhone, labelInput.trim() || 'My Safaricom Handset');

    if (sendSmsOnSave) {
      const smsOutcome = await sendPushSmsToDefaultNumber({
        phoneOverride: trimmedPhone,
        title: `Default SMS Handset Registered (+${normalized})`,
      });
      setSmsStatusMsg({
        success: smsOutcome.success,
        text: smsOutcome.success
          ? `Real-time Push SMS sent to ${smsOutcome.phone} (${smsOutcome.provider} ${smsOutcome.environment}${
              smsOutcome.messageId ? ` · ID: ${smsOutcome.messageId}` : ''
            }).`
          : `Saved number, but SMS gateway returned: ${smsOutcome.error || smsOutcome.detail}`,
      });
    }

    setIsSaving(false);
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 1400);
  };

  const handleSendPushSmsNow = async () => {
    setError(null);
    setSmsStatusMsg(null);
    const normalized = normalizeSafaricom(phoneInput);
    if (!/^254[71]\d{8}$/.test(normalized)) {
      setError('Please enter a valid Safaricom phone number before sending a TEST LIVE SMS.');
      return;
    }

    setIsSendingSms(true);
    const trimmedPhone = phoneInput.trim();
    const trimmedSenderId = senderIdInput.trim();
    setSmsSenderId(trimmedSenderId);
    setPrimaryMpesaPhone(trimmedPhone, labelInput.trim() || 'Primary Safaricom Handset');

    const res = await sendTestLiveSms(trimmedPhone, trimmedSenderId);
    setIsSendingSms(false);
    setSmsStatusMsg({
      success: res.success,
      text: res.success
        ? `TEST LIVE SMS sent to ${res.phone} via ${res.provider || "Africa's Talking"} (${
            res.environment || 'production'
          }) · Status: ${res.deliveryStatus || 'Sent'}${
            res.messageId ? ` · Msg ID: ${res.messageId}` : ''
          }${res.cost ? ` · Cost: ${res.cost}` : ''}`
        : `Could not dispatch TEST LIVE SMS: ${res.error || res.detail || 'Gateway error'}`,
    });
  };

  const handleSendTest = () => {
    setError(null);
    const normalized = normalizeSafaricom(phoneInput);
    if (!/^254[71]\d{8}$/.test(normalized)) {
      setError('Please enter a valid Safaricom phone number before sending a test STK Push.');
      return;
    }
    setPrimaryMpesaPhone(phoneInput.trim(), labelInput.trim() || 'My Safaricom Handset');
    if (onSendTestPush) {
      onSendTestPush(phoneInput.trim());
    }
  };

  const handleSelectQuickNumber = (num: string) => {
    setPhoneInput(num);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 border border-emerald-500/50 rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* Header */}
        <div className="bg-[#008542] px-6 py-4 flex items-center justify-between text-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-white text-[#008542] font-black text-sm flex items-center justify-center shadow-xs">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold tracking-tight uppercase">
                Register Handset for STK Push &amp; SMS
              </h3>
              <p className="text-[11px] text-emerald-100 font-mono">
                Default Target for Lipa Na M-Pesa &amp; Real-Time Push SMS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-white/80 hover:text-white bg-black/20 hover:bg-black/35 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSave} className="p-6 space-y-4">
          <div className="bg-emerald-50/70 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200/70 dark:border-emerald-800/50 space-y-1.5 text-xs text-emerald-900 dark:text-emerald-200">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Real-Time Handset STK &amp; SMS Dispatch</span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              Enter your Safaricom mobile number below. All <strong>STK Push prompts</strong> and{' '}
              <strong>real-time confirmation SMS alerts</strong> (deposits, withdrawals, transfers, till payments &amp; PIN balance checks) are routed to this default number.
            </p>
          </div>

          {/* Current Phone Status */}
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Default Registered Handset:</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {primaryMpesaPhone || 'None (Using default)'}
            </span>
          </div>

          {/* Phone Input Field */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Enter Your Safaricom Phone Number
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-emerald-600 dark:text-emerald-400">
                <Smartphone className="w-4 h-4" />
              </div>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setError(null);
                }}
                placeholder="07XXXXXXXX, 01XXXXXXXX, or +2547XXXXXXXX"
                required
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono font-bold text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                Daraja / SMS MSISDN:{' '}
                <strong
                  className={`font-mono ${
                    /^254[71]\d{8}$/.test(normalizeSafaricom(phoneInput))
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-500'
                  }`}
                >
                  +{normalizeSafaricom(phoneInput) || '—'}
                </strong>
              </span>
              <span className="text-slate-400">Supports 07..., 01..., or +254...</span>
            </div>
          </div>

          {/* Label Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Handset Label / Description
            </label>
            <input
              type="text"
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="e.g. Nancy's Personal iPhone"
              className="w-full text-xs py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          {/* Optional Approved Africa's Talking Sender ID */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              Approved Africa&apos;s Talking Sender ID (Optional)
            </label>
            <input
              type="text"
              value={senderIdInput}
              onChange={(e) => setSenderIdInput(e.target.value)}
              placeholder="Leave blank for default shared route, or enter e.g. APEXVAULT"
              className="w-full text-xs font-mono py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Only enter a Sender ID or shortcode approved on your <code>apexvault</code> Africa&apos;s Talking dashboard (SMS → Sender IDs).
            </p>
          </div>

          {/* Send SMS confirmation toggle */}
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={sendSmsOnSave}
              onChange={(e) => setSendSmsOnSave(e.target.checked)}
              className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Send real-time confirmation Push SMS when saving number</span>
          </label>

          {/* Quick Select from Saved Numbers */}
          {registeredMpesa.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Or select previously linked Safaricom line:
              </label>
              <div className="flex flex-wrap gap-2">
                {registeredMpesa.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectQuickNumber(m.phoneNumber)}
                    className="py-1 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-emerald-500 text-xs font-mono text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    {m.phoneNumber} ({m.label})
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {smsStatusMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 animate-fade-in ${
                smsStatusMsg.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
              }`}
            >
              <MessageSquareText className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{smsStatusMsg.text}</span>
            </div>
          )}

          {isSaved && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Default handset updated! STK Pushes and Push SMS will target this number.</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleSendPushSmsNow}
              disabled={isSendingSms || isSaving}
              className="py-2.5 px-3 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl hover:bg-blue-100 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSendingSms ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Sending SMS...</span>
                </>
              ) : (
                <>
                  <MessageSquareText className="w-3.5 h-3.5" />
                  <span>TEST LIVE SMS</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-2 ml-auto">
              {onSendTestPush && (
                <button
                  type="button"
                  onClick={handleSendTest}
                  className="py-2.5 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl hover:bg-emerald-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Test STK</span>
                </button>
              )}

              <button
                type="submit"
                disabled={isSaving || isSendingSms}
                className="py-2.5 px-4 text-xs font-bold text-white bg-[#008542] hover:bg-[#007038] rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Save Default Number</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

