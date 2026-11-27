import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';

export type CurrencyCode = 'KES' | 'USD' | 'EUR' | 'GBP';

export interface VaultAccountSnapshot {
  id: string;
  name: string;
  accountNumber: string;
  type: 'checking' | 'savings' | 'reserve';
  balance: number;
  availableBalance: number;
  currency: CurrencyCode;
}

export interface VaultTransactionRecord {
  id: string;
  referenceCode: string;
  accountId: string;
  accountName: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  channel: 'mpesa' | 'bank' | 'till' | 'internal' | 'card' | 'wallet';
  channelDetails: string;
  grossAmount: number;
  fee: number;
  netAmount: number;
  currency: CurrencyCode;
  timestamp: string;
  status: 'completed' | 'pending' | 'failed';
  source: string;
  destination: string;
  notes?: string;
  balanceAfter: number;
  twoFactorMethod: 'pin';
  twoFactorVerified: boolean;
  ussdSessionId?: string;
  checkoutRequestId?: string;
  conversationId?: string;
  originatorConversationId?: string;
  settlementNotice?: string;
}

export interface UssdSessionRecord {
  sessionId: string;
  phoneNumber: string;
  serviceCode: string;
  networkCode?: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: number;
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

export interface PendingUssdOperation {
  kind: 'stk_deposit' | 'b2c_withdrawal' | 'b2b_bank' | 'b2b_till';
  transactionId: string;
  referenceCode: string;
  accountId: string;
  targetAccountId?: string;
  amount: number;
  phoneNumber: string;
  sessionId: string;
  checkoutRequestId?: string;
  conversationId?: string;
  originatorConversationId?: string;
  createdAt: string;
  resolved: boolean;
}

export interface UssdRuntimeAdapters {
  formatSafaricomPhone: (phone: string) => string;
  isValidKenyanSafaricomPhone: (phone: string) => boolean;
  formatEatSmsDateTime: (date?: Date) => string;
  resolvePublicBaseUrl: () => { baseUrl: string; authGated: boolean };
  getDarajaStatus: () => {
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
  initiateDarajaStkPush: (params: {
    phoneNumber: string;
    amount: number;
    accountReference: string;
    transactionDesc: string;
  }) => Promise<{
    success: boolean;
    referenceCode: string;
    checkoutRequestId?: string;
    shortCode: string;
    partyB: string;
    customerMessage: string;
    error?: string;
  }>;
  queryDarajaStkStatus: (checkoutRequestId: string) => Promise<{
    status: 'pending' | 'completed' | 'failed';
    resultCode?: string;
    resultDesc?: string;
    mpesaReceiptNumber?: string;
  }>;
  initiateDarajaB2cWithdrawal: (params: {
    phoneNumber: string;
    amount: number;
    remarks: string;
    occasion: string;
  }) => Promise<{
    success: boolean;
    b2cConfigured: boolean;
    referenceCode?: string;
    conversationId?: string;
    originatorConversationId?: string;
    shortCode?: string;
    message?: string;
    error?: string;
  }>;
  initiateDarajaB2bTransfer: (params: {
    targetType: 'bank' | 'till';
    amount: number;
    accountReference: string;
    partyB: string;
    phoneNumber: string;
    remarks: string;
  }) => Promise<{
    success: boolean;
    b2bConfigured: boolean;
    referenceCode?: string;
    conversationId?: string;
    originatorConversationId?: string;
    message?: string;
    error?: string;
  }>;
  dispatchVerifiedSms: (
    phone: string,
    message: string,
    options: { deduplicationKey: string; kind: string; referenceCode: string }
  ) => Promise<{ sent: boolean; messageId?: string; deliveryStatus?: string }>;
}

const SESSION_TTL_MS = 180 * 1000; // 3-minute Safaricom USSD session timeout
const MAX_PIN_ATTEMPTS_PER_SESSION = 3;
const MAX_PIN_ATTEMPTS_PER_MSISDN = 5;
const MSISDN_LOCKOUT_MS = 5 * 60 * 1000;
const PIN_HASH_SALT = process.env.USSD_PIN_SALT || 'apex-vault-ussd-pin-salt-v1';

function hashPin(pin: string): string {
  return crypto.scryptSync(pin, PIN_HASH_SALT, 32).toString('hex');
}

function verifyPinHash(candidatePin: string, expectedHashHex: string): boolean {
  if (!/^\d{4,6}$/.test(candidatePin)) return false;
  const candidateBuf = Buffer.from(hashPin(candidatePin), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (candidateBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, expectedBuf);
}

function formatMoney(amount: number, currency: CurrencyCode = 'KES'): string {
  return `${currency} ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function maskPhone(phone: string): string {
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 7) return phone;
  return `+${clean.slice(0, 5)}***${clean.slice(-3)}`;
}

export class UssdGatewayService {
  private adapters: UssdRuntimeAdapters;
  private sessions = new Map<string, UssdSessionRecord>();
  private sessionLogs: UssdSessionRecord[] = [];
  private msisdnLockouts = new Map<string, { failures: number; lockedUntil: number }>();
  private pendingOps = new Map<string, PendingUssdOperation>();
  private sseClients = new Set<Response>();

  // Server-authoritative Vault state synced with frontend BankingContext
  private vaultAccounts: VaultAccountSnapshot[] = [
    {
      id: 'acc-checking',
      name: 'Checking Account',
      accountNumber: 'KE-01-4402-9811',
      type: 'checking',
      balance: 0,
      availableBalance: 0,
      currency: 'KES',
    },
    {
      id: 'acc-savings',
      name: 'Savings Vault',
      accountNumber: 'KE-02-8810-4420',
      type: 'savings',
      balance: 0,
      availableBalance: 0,
      currency: 'KES',
    },
    {
      id: 'acc-reserve',
      name: 'Treasury Reserve',
      accountNumber: 'KE-03-9901-7712',
      type: 'reserve',
      balance: 0,
      availableBalance: 0,
      currency: 'KES',
    },
  ];
  private vaultTransactions: VaultTransactionRecord[] = [];
  private vaultPinHash: string = hashPin('1234');
  private vaultRegisteredPhone: string = '+254797736534';
  private vaultVersion: number = 0;
  private hasSyncedData: boolean = false;
  private lastSyncedAt: string | null = null;
  private lastServerMutationAt: number = 0;
  private lastClientMutationAt: number = 0;
  private vaultFilePath: string = path.resolve(process.cwd(), '.data', 'vault-state.json');

  constructor(adapters: UssdRuntimeAdapters) {
    this.adapters = adapters;
    this.loadPersistedVaultState();
  }

  private loadPersistedVaultState() {
    try {
      if (!fs.existsSync(this.vaultFilePath)) return;
      const raw = fs.readFileSync(this.vaultFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as {
        accounts?: VaultAccountSnapshot[];
        transactions?: VaultTransactionRecord[];
        pinHash?: string;
        registeredPhone?: string;
        vaultVersion?: number;
        hasSyncedData?: boolean;
        lastSyncedAt?: string | null;
        lastServerMutationAt?: number;
        lastClientMutationAt?: number;
      };
      if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
        this.vaultAccounts = parsed.accounts.map((a) => ({
          id: String(a.id),
          name: String(a.name),
          accountNumber: String(a.accountNumber),
          type: a.type,
          balance: +Number(a.balance || 0).toFixed(2),
          availableBalance: +Number(a.availableBalance ?? a.balance ?? 0).toFixed(2),
          currency: (a.currency || 'KES') as CurrencyCode,
        }));
      }
      if (Array.isArray(parsed.transactions)) {
        this.vaultTransactions = parsed.transactions;
      }
      if (parsed.pinHash) this.vaultPinHash = parsed.pinHash;
      if (parsed.registeredPhone) this.vaultRegisteredPhone = parsed.registeredPhone;
      if (typeof parsed.vaultVersion === 'number') this.vaultVersion = parsed.vaultVersion;
      if (typeof parsed.hasSyncedData === 'boolean') this.hasSyncedData = parsed.hasSyncedData;
      if (parsed.lastSyncedAt !== undefined) this.lastSyncedAt = parsed.lastSyncedAt;
      if (typeof parsed.lastServerMutationAt === 'number') {
        this.lastServerMutationAt = parsed.lastServerMutationAt;
      }
      if (typeof parsed.lastClientMutationAt === 'number') {
        this.lastClientMutationAt = parsed.lastClientMutationAt;
      }
      const total = this.vaultAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);
      console.log(
        `Loaded persisted vault state: version=${this.vaultVersion}, totalBalance=KES ${total.toFixed(2)}, txCount=${this.vaultTransactions.length}`
      );
    } catch (err) {
      console.warn('Could not load persisted vault state:', (err as Error).message);
    }
  }

  private persistVaultState() {
    try {
      const dir = path.dirname(this.vaultFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmpPath = `${this.vaultFilePath}.tmp`;
      const snapshot = {
        vaultVersion: this.vaultVersion,
        hasSyncedData: this.hasSyncedData,
        lastSyncedAt: this.lastSyncedAt,
        lastServerMutationAt: this.lastServerMutationAt,
        lastClientMutationAt: this.lastClientMutationAt,
        accounts: this.vaultAccounts,
        transactions: this.vaultTransactions.slice(0, 80),
        pinHash: this.vaultPinHash,
        registeredPhone: this.vaultRegisteredPhone,
      };
      fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tmpPath, this.vaultFilePath);
    } catch (err) {
      console.warn('Could not persist vault state:', (err as Error).message);
    }
  }

  public addSseClient(res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    this.sseClients.add(res);
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        vaultVersion: this.vaultVersion,
        accounts: this.vaultAccounts,
        transactions: this.vaultTransactions.slice(0, 30),
        sessions: this.getRecentSessions(),
        timestamp: new Date().toISOString(),
      })}\n\n`
    );

    const keepAlive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25000);

    res.on('close', () => {
      clearInterval(keepAlive);
      this.sseClients.delete(res);
    });
  }

  private broadcastEvent(event: string, payload: unknown) {
    const line = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.sseClients) {
      if (!client.writableEnded) {
        client.write(line);
      }
    }
  }

  public broadcastCustomEvent(event: string, payload: unknown) {
    this.broadcastEvent(event, payload);
  }

  private broadcastVaultState(reason: string, meta?: Record<string, unknown>) {
    this.vaultVersion += 1;
    this.hasSyncedData = true;
    this.lastServerMutationAt = Date.now();
    this.lastSyncedAt = new Date().toISOString();
    this.persistVaultState();
    this.broadcastEvent('vault_update', {
      reason,
      vaultVersion: this.vaultVersion,
      lastSyncedAt: this.lastSyncedAt,
      lastServerMutationAt: this.lastServerMutationAt,
      accounts: this.vaultAccounts,
      transactions: this.vaultTransactions.slice(0, 50),
      sessions: this.getRecentSessions(),
      meta,
      timestamp: new Date().toISOString(),
    });
  }

  public syncVaultFromClient(payload: {
    accounts?: VaultAccountSnapshot[];
    transactions?: VaultTransactionRecord[];
    transactionPin?: string;
    registeredPhone?: string;
    force?: boolean;
    reset?: boolean;
    clientMutationAt?: number;
  }) {
    const incomingClientMutationAt =
      typeof payload.clientMutationAt === 'number' && Number.isFinite(payload.clientMutationAt)
        ? payload.clientMutationAt
        : Date.now();

    const incomingAccounts = Array.isArray(payload.accounts) ? payload.accounts : [];
    const incomingHasNonZero = incomingAccounts.some((a) => Number(a.balance || 0) > 0);
    const incomingTxCount = Array.isArray(payload.transactions) ? payload.transactions.length : 0;
    const serverTotal = this.vaultAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);

    // Guard against a fresh 0-balance browser tab wiping persisted server state unless explicitly reset
    const isFreshZeroOverwrite =
      !payload.reset &&
      !incomingHasNonZero &&
      incomingTxCount === 0 &&
      this.hasSyncedData &&
      (serverTotal > 0 || this.vaultTransactions.length > 0);

    const clientIsNewerOrAuthorized =
      payload.reset === true ||
      payload.force === true ||
      this.vaultVersion === 0 ||
      incomingClientMutationAt >= this.lastServerMutationAt;

    if (incomingAccounts.length > 0 && !isFreshZeroOverwrite && clientIsNewerOrAuthorized) {
      this.vaultAccounts = incomingAccounts.map((a) => ({
        id: String(a.id),
        name: String(a.name),
        accountNumber: String(a.accountNumber),
        type: a.type,
        balance: +Number(a.balance || 0).toFixed(2),
        availableBalance: +Number(a.availableBalance ?? a.balance ?? 0).toFixed(2),
        currency: (a.currency || 'KES') as CurrencyCode,
      }));
      this.hasSyncedData = true;
      this.lastClientMutationAt = incomingClientMutationAt;
    }

    if (payload.reset) {
      this.vaultTransactions = [];
      this.vaultVersion += 1;
      this.hasSyncedData = true;
    } else if (Array.isArray(payload.transactions) && !isFreshZeroOverwrite && clientIsNewerOrAuthorized) {
      // Merge unique transactions preserving server-recorded USSD items
      const byId = new Map<string, VaultTransactionRecord>();
      for (const tx of this.vaultTransactions) byId.set(tx.id, tx);
      for (const tx of payload.transactions.slice(0, 80)) {
        if (tx?.id && !byId.has(tx.id)) {
          byId.set(tx.id, tx);
        }
      }
      this.vaultTransactions = Array.from(byId.values())
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 100);
      if (this.vaultTransactions.length > 0) {
        this.hasSyncedData = true;
      }
    }

    if (payload.transactionPin && /^\d{4,6}$/.test(String(payload.transactionPin).trim())) {
      this.vaultPinHash = hashPin(String(payload.transactionPin).trim());
    }

    if (payload.registeredPhone) {
      this.vaultRegisteredPhone = String(payload.registeredPhone).trim();
    }

    this.lastSyncedAt = new Date().toISOString();
    this.persistVaultState();

    const totalBalance = +this.vaultAccounts
      .reduce((sum, a) => sum + Number(a.balance || 0), 0)
      .toFixed(2);

    return {
      success: true,
      rejectedFreshZeroOverwrite: isFreshZeroOverwrite,
      vaultVersion: this.vaultVersion,
      hasSyncedData: this.hasSyncedData,
      lastSyncedAt: this.lastSyncedAt,
      lastServerMutationAt: this.lastServerMutationAt,
      lastClientMutationAt: this.lastClientMutationAt,
      totalBalance,
      accounts: this.vaultAccounts,
      transactions: this.vaultTransactions.slice(0, 50),
      registeredPhone: this.vaultRegisteredPhone,
    };
  }

  public getVaultState() {
    const totalBalance = +this.vaultAccounts
      .reduce((sum, a) => sum + Number(a.balance || 0), 0)
      .toFixed(2);
    return {
      vaultVersion: this.vaultVersion,
      hasSyncedData: this.hasSyncedData,
      lastSyncedAt: this.lastSyncedAt,
      lastServerMutationAt: this.lastServerMutationAt,
      lastClientMutationAt: this.lastClientMutationAt,
      totalBalance,
      accounts: this.vaultAccounts,
      transactions: this.vaultTransactions.slice(0, 50),
      registeredPhone: this.vaultRegisteredPhone,
    };
  }

  public getRecentSessions(): UssdSessionRecord[] {
    return this.sessionLogs.slice(0, 20).map((s) => ({
      ...s,
      // Never expose raw PIN digits in session logs
      lastText: this.redactSensitiveTokens(s.lastText),
    }));
  }

  private redactSensitiveTokens(text: string): string {
    if (!text) return '';
    const parts = text.split('*');
    // Mask 4-digit PIN inputs when present at typical PIN step positions
    return parts
      .map((p, idx) => (idx >= 1 && /^\d{4}$/.test(p) ? '****' : p))
      .join('*');
  }

  private recordSessionLog(session: UssdSessionRecord) {
    const idx = this.sessionLogs.findIndex((s) => s.sessionId === session.sessionId);
    const copy: UssdSessionRecord = {
      ...session,
      lastText: this.redactSensitiveTokens(session.lastText),
    };
    if (idx >= 0) {
      this.sessionLogs[idx] = copy;
    } else {
      this.sessionLogs.unshift(copy);
      if (this.sessionLogs.length > 30) {
        this.sessionLogs.pop();
      }
    }
  }

  private verifyPinForPhone(pin: string, formattedPhone: string, session: UssdSessionRecord): {
    ok: boolean;
    errorEndMessage?: string;
  } {
    const now = Date.now();
    const msisdnState = this.msisdnLockouts.get(formattedPhone);
    if (msisdnState && msisdnState.lockedUntil > now) {
      const waitMins = Math.ceil((msisdnState.lockedUntil - now) / 60000);
      session.locked = true;
      session.status = 'locked';
      return {
        ok: false,
        errorEndMessage: `END Security Lock: Too many failed PIN attempts. Retry after ${waitMins} minute(s).`,
      };
    }

    if (!/^\d{4,6}$/.test(pin)) {
      return {
        ok: false,
        errorEndMessage: 'END Invalid PIN format. A 4-digit numeric Vault PIN is required.',
      };
    }

    const valid = verifyPinHash(pin, this.vaultPinHash);
    if (valid) {
      session.pinVerified = true;
      session.failedPinAttempts = 0;
      this.msisdnLockouts.delete(formattedPhone);
      return { ok: true };
    }

    session.failedPinAttempts += 1;
    const prevFailures = msisdnState && msisdnState.lockedUntil <= now ? msisdnState.failures : 0;
    const totalFailures = prevFailures + 1;
    const shouldLockMsisdn = totalFailures >= MAX_PIN_ATTEMPTS_PER_MSISDN;
    this.msisdnLockouts.set(formattedPhone, {
      failures: totalFailures,
      lockedUntil: shouldLockMsisdn ? now + MSISDN_LOCKOUT_MS : 0,
    });

    if (session.failedPinAttempts >= MAX_PIN_ATTEMPTS_PER_SESSION || shouldLockMsisdn) {
      session.locked = true;
      session.status = 'locked';
      return {
        ok: false,
        errorEndMessage:
          'END Incorrect PIN entered 3 times. USSD session locked for your protection.',
      };
    }

    const remaining = MAX_PIN_ATTEMPTS_PER_SESSION - session.failedPinAttempts;
    return {
      ok: false,
      errorEndMessage: `END Incorrect Vault PIN. Session ended (${remaining} attempt(s) remaining).`,
    };
  }

  private startBackgroundStkPoller(checkoutRequestId: string) {
    let attempts = 0;
    const maxAttempts = 12; // ~96 seconds
    const timer = setInterval(async () => {
      attempts += 1;
      const pending = this.pendingOps.get(checkoutRequestId);
      if (!pending || pending.resolved || attempts > maxAttempts) {
        clearInterval(timer);
        return;
      }
      try {
        const q = await this.adapters.queryDarajaStkStatus(checkoutRequestId);
        if (q.status === 'completed') {
          clearInterval(timer);
          await this.handleDarajaStkOutcome(
            checkoutRequestId,
            '0',
            q.resultDesc || 'Deposit confirmed by Safaricom.',
            q.mpesaReceiptNumber
          );
        } else if (q.status === 'failed') {
          clearInterval(timer);
          await this.handleDarajaStkOutcome(
            checkoutRequestId,
            q.resultCode || '1',
            q.resultDesc || 'Deposit cancelled or failed.'
          );
        }
      } catch {
        // continue polling silently until timeout or callback arrival
      }
    }, 8000);
  }

  public async handleDarajaStkOutcome(
    checkoutRequestId: string,
    resultCode: string,
    resultDesc: string,
    mpesaReceiptNumber?: string
  ) {
    const pending = this.pendingOps.get(checkoutRequestId);
    if (!pending || pending.resolved || pending.kind !== 'stk_deposit') {
      return;
    }
    pending.resolved = true;

    const tx = this.vaultTransactions.find((t) => t.id === pending.transactionId);
    if (resultCode === '0') {
      const account = this.vaultAccounts.find((a) => a.id === pending.accountId);
      if (account) {
        account.balance = +(account.balance + pending.amount).toFixed(2);
        account.availableBalance = account.balance;
      }
      if (tx) {
        tx.status = 'completed';
        if (mpesaReceiptNumber) tx.referenceCode = mpesaReceiptNumber;
        if (account) tx.balanceAfter = account.balance;
        tx.settlementNotice = `Confirmed by Safaricom (${mpesaReceiptNumber || checkoutRequestId}): ${resultDesc}`;
      }
      const ref = mpesaReceiptNumber || pending.referenceCode;
      const smsMsg = `${ref} Confirmed. USSD M-Pesa deposit of ${formatMoney(
        pending.amount,
        account?.currency || 'KES'
      )} into ${account?.name || 'Apex Vault'} completed on ${this.adapters.formatEatSmsDateTime()}. New Vault balance is ${formatMoney(
        account?.balance || pending.amount,
        account?.currency || 'KES'
      )}.`;
      void this.adapters.dispatchVerifiedSms(pending.phoneNumber, smsMsg, {
        deduplicationKey: `ussd:stk:${checkoutRequestId}`,
        kind: 'ussd_deposit',
        referenceCode: ref,
      });
      this.broadcastVaultState('ussd_stk_completed', {
        checkoutRequestId,
        referenceCode: ref,
        amount: pending.amount,
        status: 'completed',
      });
    } else {
      if (tx) {
        tx.status = 'failed';
        tx.settlementNotice = `Safaricom STK failed (Code ${resultCode}): ${resultDesc}`;
      }
      this.broadcastVaultState('ussd_stk_failed', {
        checkoutRequestId,
        referenceCode: pending.referenceCode,
        resultCode,
        resultDesc,
        status: 'failed',
      });
    }
  }

  public async handleDarajaB2cOutcome(
    conversationId: string,
    originatorId: string,
    resultCode: string,
    resultDesc: string,
    transactionId?: string
  ) {
    const pending =
      (conversationId && this.pendingOps.get(conversationId)) ||
      (originatorId && this.pendingOps.get(originatorId));
    if (!pending || pending.resolved || pending.kind !== 'b2c_withdrawal') {
      return;
    }
    pending.resolved = true;

    const tx = this.vaultTransactions.find((t) => t.id === pending.transactionId);
    const account = this.vaultAccounts.find((a) => a.id === pending.accountId);

    if (resultCode === '0') {
      if (tx) {
        tx.status = 'completed';
        if (transactionId) tx.referenceCode = transactionId;
        tx.settlementNotice = `Daraja B2C completed (${transactionId || pending.referenceCode}): ${resultDesc}`;
      }
      const ref = transactionId || pending.referenceCode;
      const smsMsg = `${ref} Confirmed. USSD B2C withdrawal of ${formatMoney(
        pending.amount,
        account?.currency || 'KES'
      )} sent to +${pending.phoneNumber} on ${this.adapters.formatEatSmsDateTime()}. New Vault balance is ${formatMoney(
        account?.balance || 0,
        account?.currency || 'KES'
      )}.`;
      void this.adapters.dispatchVerifiedSms(pending.phoneNumber, smsMsg, {
        deduplicationKey: `ussd:b2c:${originatorId || conversationId || ref}`,
        kind: 'ussd_withdrawal',
        referenceCode: ref,
      });
      this.broadcastVaultState('ussd_b2c_completed', {
        conversationId,
        referenceCode: ref,
        amount: pending.amount,
        status: 'completed',
      });
    } else {
      // Refund held balance when Safaricom B2C payout fails
      if (account) {
        account.balance = +(account.balance + pending.amount).toFixed(2);
        account.availableBalance = account.balance;
      }
      if (tx) {
        tx.status = 'failed';
        if (account) tx.balanceAfter = account.balance;
        tx.settlementNotice = `Daraja B2C failed & funds restored (Code ${resultCode}): ${resultDesc}`;
      }
      this.broadcastVaultState('ussd_b2c_failed', {
        conversationId,
        referenceCode: pending.referenceCode,
        resultCode,
        resultDesc,
        status: 'failed',
      });
    }
  }

  public getProvisioningStatus() {
    const daraja = this.adapters.getDarajaStatus();
    const { baseUrl, authGated } = this.adapters.resolvePublicBaseUrl();
    const serviceCode = (process.env.USSD_SERVICE_CODE || '').trim() || null;
    const webhookSecretConfigured = Boolean((process.env.USSD_WEBHOOK_SECRET || '').trim());

    const requirements = [
      {
        id: 'ussd_shortcode',
        title: 'Safaricom USSD Shortcode / Service Code Provisioning',
        configured: Boolean(serviceCode),
        detail: serviceCode
          ? `Provisioned service code configured: ${serviceCode}`
          : 'Not provisioned yet. Apply for a dedicated (*XXX#) or shared (*384*XXXX#) USSD code through Safaricom Business / Enterprise or a licensed Kenyan aggregator (e.g. Africa\'s Talking) and set USSD_SERVICE_CODE in .env.',
      },
      {
        id: 'ussd_callback',
        title: 'Public USSD Callback URL Registration',
        configured: !authGated,
        detail: `Register POST ${baseUrl}/api/ussd/callback (application/x-www-form-urlencoded → text/plain CON/END) on your Safaricom/Aggregator USSD portal.${
          authGated
            ? ' Note: Current development preview URL requires workspace authentication; deploy to a public HTTPS endpoint (APP_URL) before carrier callbacks can reach it.'
            : ''
        }`,
      },
      {
        id: 'ussd_webhook_secret',
        title: 'USSD Gateway Webhook Authentication',
        configured: webhookSecretConfigured,
        detail: webhookSecretConfigured
          ? 'Webhook shared secret (USSD_WEBHOOK_SECRET) active for x-ussd-secret verification.'
          : 'Optional: Configure USSD_WEBHOOK_SECRET in .env and carrier IP whitelisting to restrict /api/ussd/callback strictly to Safaricom/aggregator IPs.',
      },
      {
        id: 'daraja_stk',
        title: 'Daraja Production STK Push (Menu Option 2: Deposit)',
        configured: daraja.hasConsumerKey && daraja.hasConsumerSecret && daraja.hasPasskey,
        detail: `Active (${daraja.environment}) on Shortcode ${daraja.shortCode} / Till ${daraja.partyB}.`,
      },
      {
        id: 'daraja_b2c',
        title: 'Daraja B2C Payout Credentials (Menu Option 3: Withdraw)',
        configured: daraja.b2cConfigured,
        detail: daraja.b2cConfigured
          ? 'B2C InitiatorName and SecurityCredential are configured.'
          : 'Required for live Option 3 payouts: Set MPESA_B2C_INITIATOR_NAME and MPESA_B2C_SECURITY_CREDENTIAL (plus ResultURL/TimeoutURL callbacks) from your Safaricom M-Pesa Org Portal.',
      },
      {
        id: 'daraja_b2b',
        title: 'Daraja B2B Credentials (Optional Option 4 External Bank/Till)',
        configured: daraja.b2bConfigured,
        detail: daraja.b2bConfigured
          ? 'B2B credentials configured for external Equity/Till clearing.'
          : 'Internal Vault transfers work immediately; external Equity/Till Daraja B2B via USSD requires MPESA_B2B_INITIATOR_NAME & MPESA_B2B_SECURITY_CREDENTIAL.',
      },
    ];

    return {
      status: 'online',
      ussdGatewayReady: true,
      ussdServiceCodeConfigured: Boolean(serviceCode),
      ussdServiceCode: serviceCode,
      ussdWebhookSecretConfigured: webhookSecretConfigured,
      callbackUrl: `${baseUrl}/api/ussd/callback`,
      callbackAuthGated: authGated,
      daraja,
      activeSessionsCount: Array.from(this.sessions.values()).filter(
        (s) => s.status === 'active' && s.expiresAt > Date.now()
      ).length,
      recentSessions: this.getRecentSessions(),
      requirements,
      vaultAccounts: this.vaultAccounts,
    };
  }

  /**
   * Standard Safaricom / Kenyan USSD Gateway Callback Handler
   * Supports both application/x-www-form-urlencoded and application/json
   * Responds with text/plain starting with `CON ` or `END `
   */
  public async handleCallbackRequest(req: Request, res: Response, options?: { isOperatorConsole?: boolean }) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');

    // Verify optional webhook secret when configured (for external gateway calls)
    const configuredSecret = (process.env.USSD_WEBHOOK_SECRET || '').trim();
    if (configuredSecret && !options?.isOperatorConsole) {
      const incomingSecret = String(
        req.headers['x-ussd-secret'] || req.headers['authorization']?.replace(/^Bearer\s+/i, '') || ''
      ).trim();
      if (incomingSecret !== configuredSecret) {
        return res.status(401).send('END Unauthorized USSD gateway request.');
      }
    }

    const body = req.body || {};
    const rawSessionId = String(body.sessionId || body.session_id || '').trim();
    const rawPhone = String(body.phoneNumber || body.msisdn || body.phone || '').trim();
    const rawServiceCode = String(
      body.serviceCode || body.service_code || process.env.USSD_SERVICE_CODE || ''
    ).trim();
    const rawText = body.text !== undefined && body.text !== null ? String(body.text) : '';
    const networkCode = body.networkCode ? String(body.networkCode).trim() : undefined;

    if (!rawSessionId) {
      return res.status(400).send('END Missing sessionId.');
    }
    if (!rawPhone) {
      return res.status(400).send('END Missing subscriber phoneNumber.');
    }

    const formattedPhone = this.adapters.formatSafaricomPhone(rawPhone);
    if (!this.adapters.isValidKenyanSafaricomPhone(formattedPhone)) {
      return res
        .status(400)
        .send('END Invalid Safaricom MSISDN. Expected 2547XXXXXXXX or 2541XXXXXXXX.');
    }

    const now = Date.now();
    let session = this.sessions.get(rawSessionId);

    if (session) {
      // Security: verify MSISDN binding so a sessionId cannot be hijacked by another phone
      if (session.phoneNumber !== formattedPhone) {
        return res.status(403).send('END Session phone mismatch. Request denied.');
      }
      if (session.locked) {
        return res.send('END This USSD session is locked due to failed PIN attempts.');
      }
      if (session.expiresAt < now && rawText !== '') {
        session.status = 'expired';
        this.recordSessionLog(session);
        return res.send('END USSD session expired after 180s inactivity. Please dial again.');
      }
      session.updatedAt = new Date().toISOString();
      session.expiresAt = now + SESSION_TTL_MS;
      session.lastText = rawText;
    } else {
      session = {
        sessionId: rawSessionId,
        phoneNumber: formattedPhone,
        serviceCode: rawServiceCode || '(Unprovisioned)',
        networkCode,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        expiresAt: now + SESSION_TTL_MS,
        lastText: rawText,
        lastMenuState: 'MAIN_MENU',
        pinVerified: false,
        failedPinAttempts: 0,
        locked: false,
        status: 'active',
        lastResponse: '',
      };
      this.sessions.set(rawSessionId, session);
    }

    // Handle '0' back-to-main-menu shortcut if appended cleanly? Keep canonical '*' chain parsing.
    const cleanText = rawText.trim();
    const parts = cleanText === '' ? [] : cleanText.split('*').map((p) => p.trim());

    let reply = '';
    try {
      reply = await this.routeUssdTree(parts, formattedPhone, session);
    } catch (err) {
      console.error('USSD menu execution error:', err);
      reply = `END Service error: ${(err as Error).message || 'Unable to process request.'}`;
    }

    session.lastResponse = reply;
    if (reply.startsWith('END')) {
      if (!session.locked && session.status !== 'expired') {
        session.status = 'completed';
      }
    }
    this.recordSessionLog(session);
    this.broadcastEvent('ussd_session', {
      session: {
        ...session,
        lastText: this.redactSensitiveTokens(session.lastText),
      },
      maskedPhone: maskPhone(formattedPhone),
      timestamp: new Date().toISOString(),
    });

    return res.status(200).send(reply);
  }

  private async routeUssdTree(
    parts: string[],
    formattedPhone: string,
    session: UssdSessionRecord
  ): Promise<string> {
    // Root Main Menu
    if (parts.length === 0) {
      session.lastMenuState = 'MAIN_MENU';
      return [
        'CON Welcome to Kenyatta & Apex Vault',
        '1. Check account balance',
        '2. Deposit money',
        '3. Withdraw money (Daraja B2C)',
        '4. Transfer money',
        '5. View transaction history',
        '6. Exit',
      ].join('\n');
    }

    const menuChoice = parts[0];

    // -------------------------------------------------------------------------
    // OPTION 1: Check Account Balance (PIN protected)
    // -------------------------------------------------------------------------
    if (menuChoice === '1') {
      if (parts.length === 1) {
        session.lastMenuState = 'BALANCE_PIN';
        return 'CON Enter your 4-digit Vault PIN to view balances:';
      }
      const pinCheck = this.verifyPinForPhone(parts[1], formattedPhone, session);
      if (!pinCheck.ok) return pinCheck.errorEndMessage!;

      session.lastMenuState = 'BALANCE_RESULT';
      const total = this.vaultAccounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);
      const lines = this.vaultAccounts.map(
        (a, idx) => `${idx + 1}. ${a.name.split(' ')[0]}: ${formatMoney(a.balance, a.currency)}`
      );
      const ref = `BAL-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
      session.linkedReference = ref;

      // Optional real SMS notification (non-blocking)
      const smsMsg = `${ref} Confirmed. On ${this.adapters.formatEatSmsDateTime()}, Kenyatta & Apex Vault USSD balance inquiry: Total ${formatMoney(
        total,
        'KES'
      )} (${lines.join(', ')}).`;
      void this.adapters.dispatchVerifiedSms(formattedPhone, smsMsg, {
        deduplicationKey: `ussd:bal:${session.sessionId}:${ref}`,
        kind: 'ussd_balance',
        referenceCode: ref,
      });

      return [
        'END Kenyatta & Apex Vault Balances:',
        ...lines,
        `Total Vault: ${formatMoney(total, 'KES')}`,
      ].join('\n');
    }

    // -------------------------------------------------------------------------
    // OPTION 2: Deposit Money (Real Production Daraja STK Push)
    // -------------------------------------------------------------------------
    if (menuChoice === '2') {
      if (parts.length === 1) {
        session.lastMenuState = 'DEPOSIT_ACCOUNT';
        return [
          'CON Select destination account:',
          ...this.vaultAccounts.map((a, i) => `${i + 1}. ${a.name}`),
        ].join('\n');
      }

      const accIndex = Number(parts[1]) - 1;
      const targetAccount = this.vaultAccounts[accIndex];
      if (!Number.isInteger(accIndex) || !targetAccount) {
        return 'END Invalid account selection. Please dial again.';
      }

      if (parts.length === 2) {
        session.lastMenuState = 'DEPOSIT_AMOUNT';
        return `CON Deposit into ${targetAccount.name}.\nEnter amount in KES (1 - 300,000):`;
      }

      const numericAmount = Math.round(Number(parts[2]));
      if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 300000) {
        return 'END Invalid deposit amount. Must be between KES 1 and KES 300,000.';
      }

      if (parts.length === 3) {
        session.lastMenuState = 'DEPOSIT_PIN';
        return `CON Deposit ${formatMoney(numericAmount, targetAccount.currency)} to ${
          targetAccount.name
        } via M-Pesa STK.\nEnter 4-digit Vault PIN to confirm:`;
      }

      const pinCheck = this.verifyPinForPhone(parts[3], formattedPhone, session);
      if (!pinCheck.ok) return pinCheck.errorEndMessage!;

      session.lastMenuState = 'DEPOSIT_SUBMIT';
      const stkResult = await this.adapters.initiateDarajaStkPush({
        phoneNumber: formattedPhone,
        amount: numericAmount,
        accountReference: 'ApexVault',
        transactionDesc: 'USSD Deposit',
      });

      if (!stkResult.success || !stkResult.checkoutRequestId) {
        return `END Deposit failed: ${
          stkResult.error || stkResult.customerMessage || 'Safaricom Daraja rejected STK request.'
        }`;
      }

      const txId = `TX-USSD-${Date.now()}`;
      const txRecord: VaultTransactionRecord = {
        id: txId,
        referenceCode: stkResult.referenceCode,
        accountId: targetAccount.id,
        accountName: targetAccount.name,
        type: 'deposit',
        channel: 'mpesa',
        channelDetails: `+${formattedPhone} · Till ${stkResult.partyB} (USSD)`,
        grossAmount: numericAmount,
        fee: 0,
        netAmount: numericAmount,
        currency: targetAccount.currency,
        timestamp: new Date().toISOString(),
        status: 'pending',
        source: `M-Pesa +${formattedPhone}`,
        destination: `${targetAccount.name} (${targetAccount.accountNumber})`,
        notes: `USSD Deposit via Shortcode ${stkResult.shortCode} (Awaiting M-Pesa PIN)`,
        balanceAfter: targetAccount.balance,
        twoFactorMethod: 'pin',
        twoFactorVerified: true,
        ussdSessionId: session.sessionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        settlementNotice: stkResult.customerMessage,
      };
      this.vaultTransactions.unshift(txRecord);

      this.pendingOps.set(stkResult.checkoutRequestId, {
        kind: 'stk_deposit',
        transactionId: txId,
        referenceCode: stkResult.referenceCode,
        accountId: targetAccount.id,
        amount: numericAmount,
        phoneNumber: formattedPhone,
        sessionId: session.sessionId,
        checkoutRequestId: stkResult.checkoutRequestId,
        createdAt: new Date().toISOString(),
        resolved: false,
      });

      session.linkedReference = stkResult.referenceCode;
      session.linkedCheckoutRequestId = stkResult.checkoutRequestId;

      this.broadcastVaultState('ussd_stk_initiated', {
        checkoutRequestId: stkResult.checkoutRequestId,
        referenceCode: stkResult.referenceCode,
        amount: numericAmount,
        phone: formattedPhone,
      });
      this.startBackgroundStkPoller(stkResult.checkoutRequestId);

      return `END M-Pesa STK Push sent to +${formattedPhone} for ${formatMoney(
        numericAmount,
        targetAccount.currency
      )} (Ref: ${stkResult.referenceCode}). Enter your M-Pesa PIN on your phone to complete.`;
    }

    // -------------------------------------------------------------------------
    // OPTION 3: Withdraw Money through Daraja B2C (PIN + Balance + Real B2C)
    // -------------------------------------------------------------------------
    if (menuChoice === '3') {
      if (parts.length === 1) {
        session.lastMenuState = 'WITHDRAW_ACCOUNT';
        return [
          'CON Select account to withdraw from:',
          ...this.vaultAccounts.map(
            (a, i) => `${i + 1}. ${a.name} (${formatMoney(a.balance, a.currency)})`
          ),
        ].join('\n');
      }

      const accIndex = Number(parts[1]) - 1;
      const sourceAccount = this.vaultAccounts[accIndex];
      if (!Number.isInteger(accIndex) || !sourceAccount) {
        return 'END Invalid account selection. Please dial again.';
      }

      if (parts.length === 2) {
        session.lastMenuState = 'WITHDRAW_AMOUNT';
        return `CON Withdraw from ${sourceAccount.name} (Avail: ${formatMoney(
          sourceAccount.balance,
          sourceAccount.currency
        )}).\nEnter amount in KES (1 - 250,000):`;
      }

      const numericAmount = Math.round(Number(parts[2]));
      if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 250000) {
        return 'END Invalid withdrawal amount. Must be between KES 1 and KES 250,000.';
      }
      if (sourceAccount.balance < numericAmount) {
        return `END Insufficient funds in ${sourceAccount.name}. Available balance is ${formatMoney(
          sourceAccount.balance,
          sourceAccount.currency
        )}.`;
      }

      if (parts.length === 3) {
        session.lastMenuState = 'WITHDRAW_PIN';
        return `CON Withdraw ${formatMoney(
          numericAmount,
          sourceAccount.currency
        )} via Daraja B2C to +${formattedPhone}.\nEnter 4-digit Vault PIN to confirm:`;
      }

      const pinCheck = this.verifyPinForPhone(parts[3], formattedPhone, session);
      if (!pinCheck.ok) return pinCheck.errorEndMessage!;

      session.lastMenuState = 'WITHDRAW_SUBMIT';
      const b2cResult = await this.adapters.initiateDarajaB2cWithdrawal({
        phoneNumber: formattedPhone,
        amount: numericAmount,
        remarks: `USSD B2C Withdrawal from ${sourceAccount.name}`,
        occasion: 'USSDWithdrawal',
      });

      if (!b2cResult.b2cConfigured) {
        return `END Withdrawal unavailable: ${
          b2cResult.error ||
          'Safaricom Daraja B2C credentials (InitiatorName & SecurityCredential) are not provisioned on the server.'
        }`;
      }

      if (!b2cResult.success || !b2cResult.referenceCode) {
        return `END Daraja B2C withdrawal failed: ${
          b2cResult.error || 'Safaricom rejected B2C payout. No funds were deducted.'
        }`;
      }

      // Debit/hold atomically upon Daraja B2C acceptance; refunded automatically if callback fails
      sourceAccount.balance = +(sourceAccount.balance - numericAmount).toFixed(2);
      sourceAccount.availableBalance = sourceAccount.balance;

      const txId = `TX-USSD-B2C-${Date.now()}`;
      const txRecord: VaultTransactionRecord = {
        id: txId,
        referenceCode: b2cResult.referenceCode,
        accountId: sourceAccount.id,
        accountName: sourceAccount.name,
        type: 'withdrawal',
        channel: 'mpesa',
        channelDetails: `+${formattedPhone} · Daraja B2C (USSD)`,
        grossAmount: numericAmount,
        fee: 0,
        netAmount: numericAmount,
        currency: sourceAccount.currency,
        timestamp: new Date().toISOString(),
        status: 'pending',
        source: `${sourceAccount.name} (${sourceAccount.accountNumber})`,
        destination: `M-Pesa +${formattedPhone}`,
        notes: `USSD Daraja B2C Payout (Shortcode ${b2cResult.shortCode || '1411049'})`,
        balanceAfter: sourceAccount.balance,
        twoFactorMethod: 'pin',
        twoFactorVerified: true,
        ussdSessionId: session.sessionId,
        conversationId: b2cResult.conversationId,
        originatorConversationId: b2cResult.originatorConversationId,
        settlementNotice: b2cResult.message,
      };
      this.vaultTransactions.unshift(txRecord);

      const op: PendingUssdOperation = {
        kind: 'b2c_withdrawal',
        transactionId: txId,
        referenceCode: b2cResult.referenceCode,
        accountId: sourceAccount.id,
        amount: numericAmount,
        phoneNumber: formattedPhone,
        sessionId: session.sessionId,
        conversationId: b2cResult.conversationId,
        originatorConversationId: b2cResult.originatorConversationId,
        createdAt: new Date().toISOString(),
        resolved: false,
      };
      if (b2cResult.conversationId) this.pendingOps.set(b2cResult.conversationId, op);
      if (b2cResult.originatorConversationId) {
        this.pendingOps.set(b2cResult.originatorConversationId, op);
      }

      session.linkedReference = b2cResult.referenceCode;
      session.linkedConversationId = b2cResult.conversationId;

      this.broadcastVaultState('ussd_b2c_submitted', {
        referenceCode: b2cResult.referenceCode,
        conversationId: b2cResult.conversationId,
        amount: numericAmount,
        phone: formattedPhone,
      });

      return `END Daraja B2C withdrawal of ${formatMoney(
        numericAmount,
        sourceAccount.currency
      )} submitted to +${formattedPhone} (Ref: ${
        b2cResult.referenceCode
      }). Safaricom confirmation will follow shortly.`;
    }

    // -------------------------------------------------------------------------
    // OPTION 4: Transfer Money
    // -------------------------------------------------------------------------
    if (menuChoice === '4') {
      if (parts.length === 1) {
        session.lastMenuState = 'TRANSFER_TYPE';
        return [
          'CON Select transfer option:',
          '1. Internal Vault Transfer',
          '2. Equity Bank (Acc 0610179711553)',
          '3. M-Pesa Till (1878889)',
        ].join('\n');
      }

      const transferMode = parts[1];

      // 4 -> 1: Internal Vault Transfer
      if (transferMode === '1') {
        if (parts.length === 2) {
          session.lastMenuState = 'TRANSFER_INT_SOURCE';
          return [
            'CON Select source Vault account:',
            ...this.vaultAccounts.map(
              (a, i) => `${i + 1}. ${a.name} (${formatMoney(a.balance, a.currency)})`
            ),
          ].join('\n');
        }
        const srcIndex = Number(parts[2]) - 1;
        const sourceAcc = this.vaultAccounts[srcIndex];
        if (!Number.isInteger(srcIndex) || !sourceAcc) {
          return 'END Invalid source account selection.';
        }

        const otherAccounts = this.vaultAccounts.filter((a) => a.id !== sourceAcc.id);
        if (parts.length === 3) {
          session.lastMenuState = 'TRANSFER_INT_TARGET';
          return [
            `CON From ${sourceAcc.name}. Select destination:`,
            ...otherAccounts.map((a, i) => `${i + 1}. ${a.name}`),
          ].join('\n');
        }

        const dstIndex = Number(parts[3]) - 1;
        const targetAcc = otherAccounts[dstIndex];
        if (!Number.isInteger(dstIndex) || !targetAcc) {
          return 'END Invalid destination account selection.';
        }

        if (parts.length === 4) {
          session.lastMenuState = 'TRANSFER_INT_AMOUNT';
          return `CON Transfer ${sourceAcc.name} -> ${targetAcc.name}.\nAvail: ${formatMoney(
            sourceAcc.balance,
            sourceAcc.currency
          )}\nEnter amount in KES:`;
        }

        const numericAmount = Number(parts[4]);
        if (!Number.isFinite(numericAmount) || numericAmount < 1) {
          return 'END Invalid transfer amount. Must be at least KES 1.';
        }
        if (sourceAcc.balance < numericAmount) {
          return `END Insufficient balance in ${sourceAcc.name}. Available: ${formatMoney(
            sourceAcc.balance,
            sourceAcc.currency
          )}.`;
        }

        if (parts.length === 5) {
          session.lastMenuState = 'TRANSFER_INT_PIN';
          return `CON Confirm transfer of ${formatMoney(numericAmount, sourceAcc.currency)} from ${
            sourceAcc.name
          } to ${targetAcc.name}.\nEnter 4-digit Vault PIN:`;
        }

        const pinCheck = this.verifyPinForPhone(parts[5], formattedPhone, session);
        if (!pinCheck.ok) return pinCheck.errorEndMessage!;

        session.lastMenuState = 'TRANSFER_INT_DONE';
        sourceAcc.balance = +(sourceAcc.balance - numericAmount).toFixed(2);
        sourceAcc.availableBalance = sourceAcc.balance;
        targetAcc.balance = +(targetAcc.balance + numericAmount).toFixed(2);
        targetAcc.availableBalance = targetAcc.balance;

        const ref = `INT-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const txRecord: VaultTransactionRecord = {
          id: `TX-USSD-INT-${Date.now()}`,
          referenceCode: ref,
          accountId: sourceAcc.id,
          accountName: sourceAcc.name,
          type: 'transfer',
          channel: 'internal',
          channelDetails: `${sourceAcc.name} → ${targetAcc.name} (USSD)`,
          grossAmount: numericAmount,
          fee: 0,
          netAmount: numericAmount,
          currency: sourceAcc.currency,
          timestamp: new Date().toISOString(),
          status: 'completed',
          source: `${sourceAcc.name} (${sourceAcc.accountNumber})`,
          destination: `${targetAcc.name} (${targetAcc.accountNumber})`,
          notes: 'USSD Internal Vault Transfer',
          balanceAfter: sourceAcc.balance,
          twoFactorMethod: 'pin',
          twoFactorVerified: true,
          ussdSessionId: session.sessionId,
          settlementNotice: 'Completed via Apex Vault USSD Ledger.',
        };
        this.vaultTransactions.unshift(txRecord);
        session.linkedReference = ref;

        const smsMsg = `${ref} Confirmed. USSD internal transfer of ${formatMoney(
          numericAmount,
          sourceAcc.currency
        )} from ${sourceAcc.name} to ${targetAcc.name} on ${this.adapters.formatEatSmsDateTime()}. New ${
          sourceAcc.name
        } balance: ${formatMoney(sourceAcc.balance, sourceAcc.currency)}.`;
        void this.adapters.dispatchVerifiedSms(formattedPhone, smsMsg, {
          deduplicationKey: `ussd:int:${ref}`,
          kind: 'ussd_internal_transfer',
          referenceCode: ref,
        });

        this.broadcastVaultState('ussd_internal_transfer', {
          referenceCode: ref,
          amount: numericAmount,
          sourceAccountId: sourceAcc.id,
          targetAccountId: targetAcc.id,
        });

        return `END Transfer Confirmed (${ref}). ${formatMoney(
          numericAmount,
          sourceAcc.currency
        )} moved from ${sourceAcc.name} to ${targetAcc.name}. New bal: ${formatMoney(
          sourceAcc.balance,
          sourceAcc.currency
        )}.`;
      }

      // 4 -> 2 (Equity Bank 247247 / 0610179711553) or 4 -> 3 (Till 1878889) via real Daraja B2B
      if (transferMode === '2' || transferMode === '3') {
        const isBank = transferMode === '2';
        const targetLabel = isBank
          ? 'Equity Bank (0610179711553)'
          : `M-Pesa Till (${this.adapters.getDarajaStatus().partyB})`;

        if (parts.length === 2) {
          session.lastMenuState = 'TRANSFER_EXT_SOURCE';
          return [
            `CON Transfer to ${targetLabel}.\nSelect source account:`,
            ...this.vaultAccounts.map(
              (a, i) => `${i + 1}. ${a.name} (${formatMoney(a.balance, a.currency)})`
            ),
          ].join('\n');
        }

        const srcIndex = Number(parts[2]) - 1;
        const sourceAcc = this.vaultAccounts[srcIndex];
        if (!Number.isInteger(srcIndex) || !sourceAcc) {
          return 'END Invalid source account selection.';
        }

        if (parts.length === 3) {
          session.lastMenuState = 'TRANSFER_EXT_AMOUNT';
          return `CON Enter KES amount to send to ${targetLabel} (Avail: ${formatMoney(
            sourceAcc.balance,
            sourceAcc.currency
          )}):`;
        }

        const numericAmount = Math.round(Number(parts[3]));
        if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 500000) {
          return 'END Invalid amount. Enter between KES 1 and KES 500,000.';
        }
        if (sourceAcc.balance < numericAmount) {
          return `END Insufficient balance in ${sourceAcc.name}. Available: ${formatMoney(
            sourceAcc.balance,
            sourceAcc.currency
          )}.`;
        }

        if (parts.length === 4) {
          session.lastMenuState = 'TRANSFER_EXT_PIN';
          return `CON Send ${formatMoney(
            numericAmount,
            sourceAcc.currency
          )} to ${targetLabel} via Daraja B2B.\nEnter 4-digit Vault PIN:`;
        }

        const pinCheck = this.verifyPinForPhone(parts[4], formattedPhone, session);
        if (!pinCheck.ok) return pinCheck.errorEndMessage!;

        const b2bRes = await this.adapters.initiateDarajaB2bTransfer({
          targetType: isBank ? 'bank' : 'till',
          amount: numericAmount,
          accountReference: isBank ? '0610179711553' : this.adapters.getDarajaStatus().partyB,
          partyB: isBank ? '247247' : this.adapters.getDarajaStatus().partyB,
          phoneNumber: formattedPhone,
          remarks: `USSD ${targetLabel} transfer`,
        });

        if (!b2bRes.b2bConfigured) {
          return `END External USSD ${targetLabel} transfer requires Safaricom Daraja B2B credentials (MPESA_B2B_INITIATOR_NAME & MPESA_B2B_SECURITY_CREDENTIAL). Use Internal Vault Transfer (Option 1) or configure B2B credentials.`;
        }
        if (!b2bRes.success || !b2bRes.referenceCode) {
          return `END Daraja B2B transfer failed: ${
            b2bRes.error || 'Safaricom rejected B2B transfer.'
          }`;
        }

        sourceAcc.balance = +(sourceAcc.balance - numericAmount).toFixed(2);
        sourceAcc.availableBalance = sourceAcc.balance;
        const txRecord: VaultTransactionRecord = {
          id: `TX-USSD-B2B-${Date.now()}`,
          referenceCode: b2bRes.referenceCode,
          accountId: sourceAcc.id,
          accountName: sourceAcc.name,
          type: 'transfer',
          channel: isBank ? 'bank' : 'till',
          channelDetails: `${targetLabel} · Daraja B2B (USSD)`,
          grossAmount: numericAmount,
          fee: 0,
          netAmount: numericAmount,
          currency: sourceAcc.currency,
          timestamp: new Date().toISOString(),
          status: 'pending',
          source: `${sourceAcc.name} (${sourceAcc.accountNumber})`,
          destination: targetLabel,
          notes: `USSD Daraja B2B Transfer`,
          balanceAfter: sourceAcc.balance,
          twoFactorMethod: 'pin',
          twoFactorVerified: true,
          ussdSessionId: session.sessionId,
          conversationId: b2bRes.conversationId,
          originatorConversationId: b2bRes.originatorConversationId,
          settlementNotice: b2bRes.message,
        };
        this.vaultTransactions.unshift(txRecord);
        session.linkedReference = b2bRes.referenceCode;
        session.linkedConversationId = b2bRes.conversationId;

        this.broadcastVaultState('ussd_b2b_submitted', {
          referenceCode: b2bRes.referenceCode,
          amount: numericAmount,
          targetLabel,
        });

        return `END Daraja B2B transfer of ${formatMoney(
          numericAmount,
          sourceAcc.currency
        )} to ${targetLabel} submitted (Ref: ${b2bRes.referenceCode}).`;
      }

      return 'END Invalid transfer option. Please dial again.';
    }

    // -------------------------------------------------------------------------
    // OPTION 5: View Transaction History (PIN protected)
    // -------------------------------------------------------------------------
    if (menuChoice === '5') {
      if (parts.length === 1) {
        session.lastMenuState = 'HISTORY_PIN';
        return 'CON Enter your 4-digit Vault PIN to view recent transactions:';
      }
      const pinCheck = this.verifyPinForPhone(parts[1], formattedPhone, session);
      if (!pinCheck.ok) return pinCheck.errorEndMessage!;

      session.lastMenuState = 'HISTORY_RESULT';
      const recent = this.vaultTransactions.slice(0, 5);
      if (recent.length === 0) {
        return 'END No transactions recorded in your Apex Vault ledger yet.';
      }
      const rows = recent.map((t, i) => {
        const sign = t.type === 'deposit' ? '+' : '-';
        return `${i + 1}. ${t.type.toUpperCase()} ${sign}${formatMoney(
          t.netAmount,
          t.currency
        )} [${t.status}] (${t.referenceCode})`;
      });
      return ['END Recent Vault Transactions:', ...rows].join('\n');
    }

    // -------------------------------------------------------------------------
    // OPTION 6: Exit
    // -------------------------------------------------------------------------
    if (menuChoice === '6') {
      session.lastMenuState = 'EXIT';
      return 'END Thank you for banking with Kenyatta & Apex Vault. Goodbye.';
    }

    return 'END Invalid menu choice. Please dial again and select 1 to 6.';
  }
}
