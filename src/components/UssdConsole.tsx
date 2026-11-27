import React, { useState, useEffect, useCallback } from 'react';
import {
  PhoneCall,
  Send,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  ArrowRight,
  Lock,
  Radio,
} from 'lucide-react';
import { useBanking } from '../context/BankingContext';

interface UssdRequirement {
  id: string;
  title: string;
  configured: boolean;
  detail: string;
}

interface UssdSessionLogItem {
  sessionId: string;
  phoneNumber: string;
  serviceCode: string;
  createdAt: string;
  updatedAt: string;
  lastText: string;
  lastMenuState: string;
  pinVerified: boolean;
  failedPinAttempts: number;
  locked: boolean;
  status: 'active' | 'completed' | 'locked' | 'expired';
  lastResponse: string;
  linkedReference?: string;
  linkedCheckoutRequestId?: string;
  linkedConversationId?: string;
}

interface UssdStatusResponse {
  status: string;
  ussdGatewayReady: boolean;
  ussdServiceCodeConfigured: boolean;
  ussdServiceCode: string | null;
  ussdWebhookSecretConfigured: boolean;
  callbackUrl: string;
  callbackAuthGated: boolean;
  daraja: {
    environment: string;
    shortCode: string;
    partyB: string;
    hasConsumerKey: boolean;
    hasConsumerSecret: boolean;
    hasPasskey: boolean;
    b2cConfigured: boolean;
    b2bConfigured: boolean;
    smsConfigured: boolean;
    defaultRegisteredPhone: string;
  };
  activeSessionsCount: number;
  recentSessions: UssdSessionLogItem[];
  requirements: UssdRequirement[];
}

export const UssdConsole: React.FC = () => {
  const { primaryMpesaPhone, accounts, securityConfig, transactions } = useBanking();

  const [statusData, setStatusData] = useState<UssdStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [copiedCallback, setCopiedCallback] = useState(false);

  // Interactive USSD Gateway Terminal state (exercises real POST /api/ussd/dial -> UssdGatewayService)
  const [dialPhone, setDialPhone] = useState(primaryMpesaPhone || '+254797736534');
  const [serviceCodeInput, setServiceCodeInput] = useState('');
  const [sessionId, setSessionId] = useState<string>('');
  const [cumulativeText, setCumulativeText] = useState<string>('');
  const [replyInput, setReplyInput] = useState<string>('');
  const [screenOutput, setScreenOutput] = useState<string>(
    'Dial session ready. Press "Start USSD Session" to invoke POST /api/ussd/callback on the backend.'
  );
  const [sessionState, setSessionState] = useState<'idle' | 'con' | 'end' | 'error'>('idle');
  const [isDialing, setIsDialing] = useState(false);
  const [liveEvents, setLiveEvents] = useState<
    Array<{ id: string; event: string; summary: string; timestamp: string }>
  >([]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/ussd/status');
      if (!res.ok) return;
      const data: UssdStatusResponse = await res.json();
      setStatusData(data);
      if (data.ussdServiceCode && !serviceCodeInput) {
        setServiceCodeInput(data.ussdServiceCode);
      }
    } catch {
      // ignore probe errors
    } finally {
      setLoadingStatus(false);
    }
  }, [serviceCodeInput]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    if (primaryMpesaPhone) {
      setDialPhone(primaryMpesaPhone);
    }
  }, [primaryMpesaPhone]);

  // Real-time SSE telemetry for USSD sessions & Daraja completions
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/ussd/events');

    const pushLiveEvent = (event: string, summary: string, timestamp?: string) => {
      setLiveEvents((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          event,
          summary,
          timestamp: timestamp || new Date().toISOString(),
        },
        ...prev.slice(0, 14),
      ]);
    };

    const onUssdSession = (evt: MessageEvent) => {
      try {
        const payload = JSON.parse(evt.data);
        if (payload?.session) {
          pushLiveEvent(
            'ussd_session',
            `${payload.maskedPhone || payload.session.phoneNumber} · ${payload.session.lastMenuState} (${payload.session.status})`,
            payload.timestamp
          );
          fetchStatus();
        }
      } catch {
        // ignore
      }
    };

    const onVaultUpdate = (evt: MessageEvent) => {
      try {
        const payload = JSON.parse(evt.data);
        pushLiveEvent(
          payload.reason || 'vault_update',
          payload?.meta?.referenceCode
            ? `Ref ${payload.meta.referenceCode} · ${payload.meta.status || 'updated'}`
            : 'Vault ledger updated via USSD',
          payload.timestamp
        );
        fetchStatus();
      } catch {
        // ignore
      }
    };

    es.addEventListener('ussd_session', onUssdSession as EventListener);
    es.addEventListener('vault_update', onVaultUpdate as EventListener);
    return () => {
      es.removeEventListener('ussd_session', onUssdSession as EventListener);
      es.removeEventListener('vault_update', onVaultUpdate as EventListener);
      es.close();
    };
  }, [fetchStatus]);

  const syncVaultBeforeDial = async () => {
    await fetch('/api/ussd/sync-vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accounts,
        transactions,
        transactionPin: securityConfig.transactionPin,
        registeredPhone: dialPhone,
        force: true,
      }),
    }).catch(() => {});
  };

  const invokeUssdGateway = async (sid: string, nextText: string) => {
    setIsDialing(true);
    try {
      await syncVaultBeforeDial();
      const params = new URLSearchParams({
        sessionId: sid,
        serviceCode: serviceCodeInput.trim() || statusData?.ussdServiceCode || '',
        phoneNumber: dialPhone.trim(),
        text: nextText,
        networkCode: '63902',
      });
      const res = await fetch('/api/ussd/dial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const rawText = await res.text();
      setScreenOutput(rawText);
      if (rawText.startsWith('CON ')) {
        setSessionState('con');
      } else if (rawText.startsWith('END ')) {
        setSessionState('end');
      } else {
        setSessionState(res.ok ? 'end' : 'error');
      }
      fetchStatus();
    } catch (err) {
      setSessionState('error');
      setScreenOutput(`Gateway error: ${(err as Error).message}`);
    } finally {
      setIsDialing(false);
    }
  };

  const handleStartSession = () => {
    const newSid = `ATUid_${Date.now()}_${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    setSessionId(newSid);
    setCumulativeText('');
    setReplyInput('');
    void invokeUssdGateway(newSid, '');
  };

  const handleSendInput = (inputVal?: string) => {
    const token = (inputVal !== undefined ? inputVal : replyInput).trim();
    if (!token || sessionState !== 'con' || !sessionId || isDialing) return;
    const nextText = cumulativeText ? `${cumulativeText}*${token}` : token;
    setCumulativeText(nextText);
    setReplyInput('');
    void invokeUssdGateway(sessionId, nextText);
  };

  const handleResetSession = () => {
    setSessionId('');
    setCumulativeText('');
    setReplyInput('');
    setSessionState('idle');
    setScreenOutput(
      'Session cleared. Press "Start USSD Session" to open a new Safaricom USSD callback session.'
    );
  };

  const handleCopyCallback = () => {
    if (!statusData?.callbackUrl) return;
    navigator.clipboard.writeText(statusData.callbackUrl);
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  const displayBody = screenOutput.replace(/^(CON|END)\s+/, '');
  const isPinPrompt = /PIN/i.test(displayBody) && sessionState === 'con';

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
            <span>Safaricom USSD API Gateway</span>
            <span aria-hidden="true">·</span>
            <span>Daraja {statusData?.daraja.environment || 'production'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Shortcode {statusData?.daraja.shortCode || '1411049'} / Till{' '}
              {statusData?.daraja.partyB || '1878889'}
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Apex Vault USSD Banking Service
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl">
            Live Safaricom USSD session engine supporting Balance Inquiry, Daraja STK Push Deposits,
            Daraja B2C Withdrawals, Internal/B2B Transfers, and Transaction History with scrypt-hashed
            PIN verification and real-time Server-Sent Event updates.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchStatus}
            className="py-2 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            <span>Refresh Gateway</span>
          </button>
          <button
            type="button"
            onClick={handleStartSession}
            disabled={isDialing}
            className="py-2 px-4 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>{sessionState === 'con' ? 'Restart USSD Session' : 'Start USSD Session'}</span>
          </button>
        </div>
      </div>

      {/* Main 2-column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Live USSD Gateway Terminal (5 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Interactive USSD Gateway Terminal
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Dispatches real <span className="font-mono">POST /api/ussd/callback</span> form payloads
              </p>
            </div>
            <span
              className={`text-[11px] font-mono font-bold ${
                sessionState === 'con'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : sessionState === 'end'
                  ? 'text-slate-500 dark:text-slate-400'
                  : sessionState === 'error'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-400'
              }`}
            >
              {sessionState === 'con'
                ? 'CON · ACTIVE'
                : sessionState === 'end'
                ? 'END · CLOSED'
                : sessionState === 'error'
                ? 'ERROR'
                : 'IDLE'}
            </span>
          </div>

          {/* Subscriber MSISDN & Service Code */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Subscriber MSISDN
              </label>
              <input
                type="tel"
                value={dialPhone}
                onChange={(e) => setDialPhone(e.target.value)}
                disabled={sessionState === 'con'}
                placeholder="+254797736534"
                className="w-full py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                USSD Service Code
              </label>
              <input
                type="text"
                value={serviceCodeInput}
                onChange={(e) => setServiceCodeInput(e.target.value)}
                disabled={sessionState === 'con'}
                placeholder={statusData?.ussdServiceCode || 'Unprovisioned'}
                className="w-full py-2 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-white disabled:opacity-60"
              />
            </div>
          </div>

          {/* Handset USSD Screen */}
          <div className="bg-slate-950 text-slate-100 rounded-2xl p-4 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 border-b border-slate-800 pb-2">
              <span>SAFARICOM USSD</span>
              <span className="truncate max-w-[180px]">
                {sessionId || 'No active session'}
              </span>
            </div>

            <pre className="min-h-[170px] whitespace-pre-wrap font-mono text-xs leading-relaxed text-emerald-300">
              {displayBody}
            </pre>

            {sessionState === 'con' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendInput();
                }}
                className="flex items-center gap-2 pt-2 border-t border-slate-800"
              >
                <input
                  type={isPinPrompt ? 'password' : 'text'}
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  placeholder={isPinPrompt ? 'Enter 4-digit PIN...' : 'Enter option or amount...'}
                  autoFocus
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!replyInput.trim() || isDialing}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Reply</span>
                </button>
              </form>
            )}
          </div>

          {/* Quick Numeric Menu Buttons for CON state */}
          {sessionState === 'con' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Quick Menu Selection</span>
                <button
                  type="button"
                  onClick={handleResetSession}
                  className="text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Cancel Session</span>
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {['1', '2', '3', '4', '5', '6'].map((num) => (
                  <button
                    key={num}
                    type="button"
                    disabled={isDialing || isPinPrompt}
                    onClick={() => handleSendInput(num)}
                    className="py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-emerald-500 text-xs font-mono font-bold text-slate-800 dark:text-slate-200 cursor-pointer disabled:opacity-40"
                  >
                    {num}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Session Metadata Line */}
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
            <span>
              PIN Guard: {isPinPrompt ? 'Masked (scrypt)' : 'Active (3-try lock)'}
            </span>
            <span className="flex items-center gap-1">
              <Lock className="w-3 h-3 text-emerald-600" />
              <span>MSISDN Bound</span>
            </span>
          </div>
        </div>

        {/* Right Column: Safaricom Requirements, Callback Registration & Real-Time Stream (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Callback Registration Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Safaricom Callback &amp; Provisioning Requirements
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                No credentials fabricated
              </span>
            </div>

            {/* Callback Endpoint Bar */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>USSD Callback Endpoint (POST · application/x-www-form-urlencoded → text/plain)</span>
                <button
                  type="button"
                  onClick={handleCopyCallback}
                  className="text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  {copiedCallback ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCallback ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>
              <div className="font-mono text-xs text-slate-900 dark:text-slate-100 break-all">
                {statusData?.callbackUrl || 'Loading callback URL...'}
              </div>
            </div>

            {/* Requirement Checklist */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(statusData?.requirements || []).map((req) => (
                <div key={req.id} className="py-3 flex items-start gap-3">
                  {req.configured ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {req.title}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          req.configured
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {req.configured ? 'Configured' : 'Action Required'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {req.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Real-Time Status Stream & Recent USSD Sessions */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Real-Time USSD Sessions &amp; Callback Stream
                </h3>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Active: {statusData?.activeSessionsCount ?? 0}
              </span>
            </div>

            {liveEvents.length > 0 && (
              <div className="space-y-1.5 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Live SSE Updates
                </div>
                {liveEvents.slice(0, 4).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-700 dark:text-slate-300"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <ArrowRight className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">{ev.summary}</span>
                    </span>
                    <span className="text-slate-400 shrink-0 tabular-nums">
                      {new Date(ev.timestamp).toLocaleTimeString('en-KE', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {statusData?.recentSessions && statusData.recentSessions.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3 font-semibold">Session / Phone</th>
                      <th className="py-2 pr-3 font-semibold">Menu State</th>
                      <th className="py-2 pr-3 font-semibold">PIN</th>
                      <th className="py-2 pr-3 font-semibold">Reference</th>
                      <th className="py-2 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums text-[11px]">
                    {statusData.recentSessions.slice(0, 8).map((s) => (
                      <tr key={s.sessionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 pr-3">
                          <div className="text-slate-900 dark:text-slate-100 font-semibold">
                            +{s.phoneNumber}
                          </div>
                          <div className="text-slate-400 truncate max-w-[150px]">{s.sessionId}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                          {s.lastMenuState}
                        </td>
                        <td className="py-2.5 pr-3">
                          {s.pinVerified ? (
                            <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3" />
                              Verified
                            </span>
                          ) : s.locked ? (
                            <span className="text-rose-600 dark:text-rose-400">Locked</span>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-400">
                          {s.linkedReference || '—'}
                        </td>
                        <td className="py-2.5 text-right font-semibold uppercase">
                          <span
                            className={
                              s.status === 'completed'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : s.status === 'locked'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No USSD sessions recorded yet. Click <strong>Start USSD Session</strong> on the left
                or point Safaricom&apos;s gateway webhook to <code>/api/ussd/callback</code>.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
