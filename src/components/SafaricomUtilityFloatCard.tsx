import React, { useState, useEffect, useRef } from 'react';
import {
  RefreshCw,
  ShieldCheck,
  Settings,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Landmark,
} from 'lucide-react';
import { formatCurrency, formatKenyaSmsTimestamp } from '../utils/formatters';

interface SafaricomSubAccountBalance {
  accountName: string;
  currency: string;
  currentBalance: number;
  availableBalance: number;
  unclearedBalance: number;
  reservedBalance: number;
}

interface OrgBalanceRecord {
  id: string;
  shortCode: string;
  identifierType: '4' | '2';
  environment: string;
  resultUrl: string;
  callbackAuthGated: boolean;
  conversationId?: string;
  originatorConversationId: string;
  latestStatus: 'pending' | 'completed' | 'failed';
  latestResultCode?: string;
  latestResultDesc?: string;
  transactionId?: string;
  boCompletedTime?: string;
  accounts?: SafaricomSubAccountBalance[];
  utilityAvailableBalance?: number;
  workingAvailableBalance?: number;
  receivedAt?: string;
  createdAt?: string;
}

export const SafaricomUtilityFloatCard: React.FC = () => {
  const [configuredOnServer, setConfiguredOnServer] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState('');
  const [callbackAuthGated, setCallbackAuthGated] = useState(false);
  const [latestCompleted, setLatestCompleted] = useState<OrgBalanceRecord | null>(null);

  const [showSetup, setShowSetup] = useState(false);
  const [shortCode, setShortCode] = useState('1411049');
  const [identifierType, setIdentifierType] = useState<'4' | '2'>('4');
  const [env, setEnv] = useState<'production' | 'sandbox'>('production');
  const [initiatorName, setInitiatorName] = useState('');
  const [securityCredential, setSecurityCredential] = useState('');
  const [initiatorPassword, setInitiatorPassword] = useState('');
  const [certPem, setCertPem] = useState('');
  const [customResultUrl, setCustomResultUrl] = useState('');

  const [isQuerying, setIsQuerying] = useState(false);
  const [pendingNotice, setPendingNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const pollTimerRef = useRef<number | null>(null);

  const loadLatestStatus = async () => {
    try {
      const res = await fetch('/api/mpesa/account-balance/latest');
      if (!res.ok) return;
      const data = await res.json();
      setConfiguredOnServer(Boolean(data.configured));
      if (data.resultUrl) setCallbackUrl(data.resultUrl);
      setCallbackAuthGated(Boolean(data.callbackAuthGated));
      if (data.latestCompleted) {
        setLatestCompleted(data.latestCompleted);
      }

      try {
        const saved = localStorage.getItem('apex_mpesa_b2c_config_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed.b2cShortCode) setShortCode(parsed.b2cShortCode);
          if (parsed.b2cInitiatorName) setInitiatorName(parsed.b2cInitiatorName);
          if (parsed.b2cEnv === 'production' || parsed.b2cEnv === 'sandbox') {
            setEnv(parsed.b2cEnv);
          }
          return;
        }
      } catch {
        // ignore storage errors
      }
      if (data.shortCode) setShortCode(String(data.shortCode));
      if (data.initiatorName) setInitiatorName(String(data.initiatorName));
    } catch {
      // ignore network fetch failure
    }
  };

  useEffect(() => {
    void loadLatestStatus();

    if (typeof EventSource !== 'undefined') {
      const es = new EventSource('/api/ussd/events');
      const onOrgBalance = (evt: MessageEvent) => {
        try {
          const updated = JSON.parse(evt.data) as OrgBalanceRecord;
          if (updated.latestStatus === 'completed') {
            setLatestCompleted(updated);
            setIsQuerying(false);
            setPendingNotice('');
            setErrorMsg('');
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          } else if (updated.latestStatus === 'failed') {
            setIsQuerying(false);
            setPendingNotice('');
            setErrorMsg(
              updated.latestResultDesc ||
                `Safaricom rejected Account Balance query (Code ${updated.latestResultCode || 'err'}).`
            );
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }
        } catch {
          // ignore malformed event
        }
      };
      es.addEventListener('org_balance_update', onOrgBalance as EventListener);
      return () => {
        es.removeEventListener('org_balance_update', onOrgBalance as EventListener);
        es.close();
        if (pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
        }
      };
    }
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  const handleQuerySafaricomBalance = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setPendingNotice('');
    setIsQuerying(true);

    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }

    try {
      try {
        const existingRaw = localStorage.getItem('apex_mpesa_b2c_config_v1');
        const existing = existingRaw ? JSON.parse(existingRaw) : {};
        localStorage.setItem(
          'apex_mpesa_b2c_config_v1',
          JSON.stringify({
            ...existing,
            b2cShortCode: shortCode.trim() || '1411049',
            b2cInitiatorName: initiatorName.trim(),
            b2cEnv: env,
          })
        );
      } catch {
        // ignore storage errors
      }

      const res = await fetch('/api/mpesa/account-balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shortCode: shortCode.trim() || '1411049',
          identifierType,
          customInitiatorName: initiatorName.trim() || undefined,
          customSecurityCredential: securityCredential.trim() || undefined,
          customInitiatorPassword: initiatorPassword.trim() || undefined,
          customCertPem: certPem.trim() || undefined,
          customEnv: env,
          customResultUrl: customResultUrl.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setIsQuerying(false);
        setErrorMsg(
          data.error || 'Could not initiate Safaricom Account Balance query.'
        );
        if (data.balanceApiConfigured === false) {
          setShowSetup(true);
        }
        return;
      }

      setPendingNotice(
        `Safaricom accepted query (ConversationID: ${data.conversationId || data.originatorConversationId}). Waiting for callback at ${data.resultUrl}...`
      );

      let attempts = 0;
      pollTimerRef.current = window.setInterval(async () => {
        attempts += 1;
        try {
          const pollRes = await fetch('/api/mpesa/account-balance-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationId: data.conversationId,
              originatorConversationId: data.originatorConversationId,
            }),
          });
          const pollData = await pollRes.json();
          if (pollData.status === 'completed') {
            setIsQuerying(false);
            setPendingNotice('');
            setErrorMsg('');
            await loadLatestStatus();
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          } else if (pollData.status === 'failed') {
            setIsQuerying(false);
            setPendingNotice('');
            setErrorMsg(pollData.resultDesc || 'Safaricom returned an error for Account Balance.');
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          } else if (attempts >= 15) {
            setIsQuerying(false);
            setPendingNotice(
              'Safaricom accepted the query, but no callback has reached ResultURL yet. Ensure ResultURL is publicly reachable without login gating.'
            );
            if (pollTimerRef.current) {
              window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
            }
          }
        } catch {
          // continue polling until limit
        }
      }, 3000);
    } catch (err) {
      setIsQuerying(false);
      setErrorMsg((err as Error).message || 'Network error querying Safaricom Account Balance.');
    }
  };

  const hasOperatorInput = Boolean(
    configuredOnServer ||
      (initiatorName.trim() && (securityCredential.trim() || (initiatorPassword.trim() && certPem.trim())))
  );

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Landmark className="w-4 h-4 text-[#008542] dark:text-emerald-400 shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Safaricom Organization Utility Float
            </h3>
            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Daraja Account Balance API
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Checks real M-Pesa B2C disbursement float on Safaricom Shortcode{' '}
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
              {shortCode || '1411049'}
            </span>{' '}
            (separate from the in-app vault ledger).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowSetup((prev) => !prev)}
            className="py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-emerald-600" />
            <span>{hasOperatorInput ? 'Operator Settings' : 'Configure Operator'}</span>
            {showSetup ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => void handleQuerySafaricomBalance()}
            disabled={isQuerying}
            className="py-2 px-3.5 rounded-xl bg-[#008542] hover:bg-[#007038] text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isQuerying ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking Float...</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Check Utility Float</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Latest Verified Safaricom Balance Snapshot */}
      {latestCompleted && Array.isArray(latestCompleted.accounts) && latestCompleted.accounts.length > 0 ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60">
              <div className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                Safaricom Utility Account (B2C Float)
              </div>
              <div className="text-xl font-black font-mono tabular-nums text-emerald-900 dark:text-emerald-200 mt-1">
                {latestCompleted.utilityAvailableBalance !== undefined
                  ? formatCurrency(latestCompleted.utilityAvailableBalance, 'KES')
                  : '—'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Working Account Balance
              </div>
              <div className="text-xl font-black font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {latestCompleted.workingAvailableBalance !== undefined
                  ? formatCurrency(latestCompleted.workingAvailableBalance, 'KES')
                  : '—'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                Last Safaricom Callback
              </div>
              <div className="text-xs font-mono font-semibold text-slate-800 dark:text-slate-200 mt-1.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  {latestCompleted.receivedAt
                    ? formatKenyaSmsTimestamp(latestCompleted.receivedAt)
                    : 'Verified'}
                </span>
              </div>
              {latestCompleted.transactionId && (
                <div className="text-[10px] font-mono text-slate-500 mt-1">
                  Ref: {latestCompleted.transactionId}
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2 px-3 font-semibold">M-Pesa Org Account</th>
                  <th className="py-2 px-3 font-semibold text-right">Available</th>
                  <th className="py-2 px-3 font-semibold text-right">Current</th>
                  <th className="py-2 px-3 font-semibold text-right">Uncleared</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {latestCompleted.accounts.map((acc) => (
                  <tr key={acc.accountName}>
                    <td className="py-2 px-3 font-sans font-medium text-slate-800 dark:text-slate-200">
                      {acc.accountName}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-900 dark:text-white">
                      {acc.currency} {acc.availableBalance.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-600 dark:text-slate-400">
                      {acc.currency} {acc.currentBalance.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-500">
                      {acc.currency} {acc.unclearedBalance.toLocaleString('en-KE', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            {configuredOnServer ? (
              <span>
                Safaricom Account Balance API credentials are ready on the server. Click{' '}
                <strong>Check Utility Float</strong> to query your live Safaricom M-Pesa Organization Utility & Working balances.
              </span>
            ) : (
              <span>
                To inspect your actual Safaricom Organization Utility float live, configure your M-Pesa Org Portal{' '}
                <strong>Initiator Name</strong> &amp; <strong>SecurityCredential</strong> under{' '}
                <strong>Configure Operator</strong> (the same API Operator used for B2C Withdrawals).
              </span>
            )}
          </div>
        </div>
      )}

      {pendingNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
          <Loader2 className={`w-4 h-4 shrink-0 mt-0.5 ${isQuerying ? 'animate-spin' : ''}`} />
          <span>{pendingNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{errorMsg}</span>
        </div>
      )}

      {callbackAuthGated && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
          <strong>Public Callback Notice:</strong> Default callback URL (
          <code className="font-mono">{callbackUrl}</code>) points to an auth-gated preview URL. Set a public{' '}
          <code className="font-mono">ResultURL</code> below (or use your public shared URL) so Safaricom can deliver the asynchronous balance payload.
        </div>
      )}

      {/* Collapsible Operator Credential Form */}
      {showSetup && (
        <form
          onSubmit={handleQuerySafaricomBalance}
          className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Shortcode / Till (PartyA)
              </label>
              <input
                type="text"
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value)}
                placeholder="1411049"
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Identifier Type
              </label>
              <select
                value={identifierType}
                onChange={(e) => setIdentifierType(e.target.value as '4' | '2')}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              >
                <option value="4">4 · Organization Shortcode / HO (1411049)</option>
                <option value="2">2 · Till Number (1878889)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Daraja Environment
              </label>
              <select
                value={env}
                onChange={(e) => setEnv(e.target.value as 'production' | 'sandbox')}
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              >
                <option value="production">Production (api.safaricom.co.ke)</option>
                <option value="sandbox">Sandbox (sandbox.safaricom.co.ke)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Initiator Name (API Operator)
              </label>
              <input
                type="text"
                value={initiatorName}
                onChange={(e) => setInitiatorName(e.target.value)}
                placeholder="e.g. apiop_apex"
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                SecurityCredential (Base64)
              </label>
              <input
                type="password"
                value={securityCredential}
                onChange={(e) => setSecurityCredential(e.target.value)}
                placeholder="Paste Base64 SecurityCredential (or password + cert below)"
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Or Initiator Password
              </label>
              <input
                type="password"
                value={initiatorPassword}
                onChange={(e) => setInitiatorPassword(e.target.value)}
                placeholder="Plaintext API operator password"
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Safaricom Public Cert (.cer PEM)
              </label>
              <input
                type="text"
                value={certPem}
                onChange={(e) => setCertPem(e.target.value)}
                placeholder="-----BEGIN CERTIFICATE-----..."
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Public ResultURL Override (Optional)
            </label>
            <input
              type="url"
              value={customResultUrl}
              onChange={(e) => setCustomResultUrl(e.target.value)}
              placeholder="https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app/api/payments/daraja-balance-result"
              className="w-full py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="submit"
              disabled={isQuerying}
              className="py-2 px-4 rounded-xl bg-[#008542] hover:bg-[#007038] text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {isQuerying ? 'Querying Safaricom...' : 'Run Live Balance Query'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
