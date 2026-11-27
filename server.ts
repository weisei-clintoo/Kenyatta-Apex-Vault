import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { UssdGatewayService } from './ussdService';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// Cloud Run presets PORT=8080 which is used by the reverse proxy. Dev server must bind to port 3000.
const PORT = 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Safaricom Daraja API Credentials
const MPESA_CONSUMER_KEY =
  process.env.MPESA_CONSUMER_KEY || 'CtCJ5edVpsesiLuNMZjWEGkluBC2mrZVrA6wHfejidrGJYt0';
const MPESA_CONSUMER_SECRET =
  process.env.MPESA_CONSUMER_SECRET || '5kPwugwpR7h30bZAufr79ZFzEE0vIPjDZiAxccIhwm2jqs2Sfv1rbVXPYh0kA2O7';
const MPESA_PASSKEY =
  process.env.MPESA_PASSKEY || 'afd38fb19114ac6dfbc8b252569ebeb6253f9c2ac9c78c8bd1f3eb4f40d3605b';
const MPESA_SHORTCODE = process.env.MPESA_SHORTCODE || '1411049';
const MPESA_PARTY_B = process.env.MPESA_PARTY_B || '1878889';
const MPESA_TRANSACTION_TYPE = process.env.MPESA_TRANSACTION_TYPE || 'CustomerBuyGoodsOnline';
const MPESA_ENV = process.env.MPESA_ENV || 'production';
const DEFAULT_REGISTERED_PHONE = process.env.DEFAULT_REGISTERED_PHONE || '+254797736534';

// Safaricom Daraja B2C Payout Configuration (optional env overrides)
const MPESA_B2C_SHORTCODE = process.env.MPESA_B2C_SHORTCODE || MPESA_SHORTCODE;
const MPESA_B2C_INITIATOR_NAME = process.env.MPESA_B2C_INITIATOR_NAME || '';
const MPESA_B2C_SECURITY_CREDENTIAL = process.env.MPESA_B2C_SECURITY_CREDENTIAL || '';
const MPESA_B2C_INITIATOR_PASSWORD = process.env.MPESA_B2C_INITIATOR_PASSWORD || '';
const MPESA_B2C_CERT_PEM = process.env.MPESA_B2C_CERT_PEM || '';
const MPESA_B2C_COMMAND_ID = process.env.MPESA_B2C_COMMAND_ID || 'BusinessPayment';
const MPESA_B2C_CONSUMER_KEY = process.env.MPESA_B2C_CONSUMER_KEY || '';
const MPESA_B2C_CONSUMER_SECRET = process.env.MPESA_B2C_CONSUMER_SECRET || '';

// Safaricom Daraja B2B Paybill Configuration (optional env overrides for Equity 247247 transfers)
const MPESA_B2B_SHORTCODE = process.env.MPESA_B2B_SHORTCODE || MPESA_B2C_SHORTCODE;
const MPESA_B2B_INITIATOR_NAME =
  process.env.MPESA_B2B_INITIATOR_NAME || MPESA_B2C_INITIATOR_NAME;
const MPESA_B2B_SECURITY_CREDENTIAL =
  process.env.MPESA_B2B_SECURITY_CREDENTIAL || MPESA_B2C_SECURITY_CREDENTIAL;
const MPESA_B2B_INITIATOR_PASSWORD =
  process.env.MPESA_B2B_INITIATOR_PASSWORD || MPESA_B2C_INITIATOR_PASSWORD;
const MPESA_B2B_CERT_PEM = process.env.MPESA_B2B_CERT_PEM || MPESA_B2C_CERT_PEM;

const DARAJA_BASE_URL =
  MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';

interface StkCallbackRecord {
  checkoutRequestId: string;
  merchantRequestId?: string;
  resultCode: string;
  resultDesc: string;
  mpesaReceiptNumber?: string;
  amount?: number;
  phoneNumber?: string;
  receivedAt: string;
}

interface StkTransactionLog {
  id: string;
  timestampEat: string;
  createdAt: string;
  phone: string;
  amount: number;
  shortCode: string;
  partyB: string;
  transactionType: string;
  environment: string;
  callbackUrl: string;
  callbackAuthGated: boolean;
  darajaAccepted: boolean;
  responseCode?: string;
  responseDescription?: string;
  merchantRequestId?: string;
  checkoutRequestId: string;
  errorMessage?: string;
  latestStatus: 'pending' | 'completed' | 'failed';
  latestResultCode?: string;
  latestResultDesc?: string;
  mpesaReceiptNumber?: string;
}

// In-memory stores for Safaricom STK and B2C IPN callback results
const stkCallbackStore = new Map<string, StkCallbackRecord>();
const stkTransactionLogs: StkTransactionLog[] = [];

interface B2cCallbackRecord {
  conversationId: string;
  originatorConversationId: string;
  resultCode: string;
  resultDesc: string;
  transactionId?: string;
  amount?: number;
  receiverName?: string;
  receivedAt: string;
}

interface B2cTransactionLog {
  id: string;
  timestampEat: string;
  createdAt: string;
  phone: string;
  amount: number;
  b2cShortCode: string;
  commandId: string;
  initiatorName: string;
  environment: string;
  resultUrl: string;
  darajaAccepted: boolean;
  conversationId?: string;
  originatorConversationId: string;
  errorMessage?: string;
  latestStatus: 'pending' | 'completed' | 'failed';
  latestResultCode?: string;
  latestResultDesc?: string;
  mpesaReceiptNumber?: string;
}

const b2cCallbackStore = new Map<string, B2cCallbackRecord>();
const b2cTransactionLogs: B2cTransactionLog[] = [];

function recordB2cLog(entry: B2cTransactionLog) {
  const existingIdx = b2cTransactionLogs.findIndex(
    (l) => l.originatorConversationId === entry.originatorConversationId
  );
  if (existingIdx >= 0) {
    b2cTransactionLogs[existingIdx] = entry;
  } else {
    b2cTransactionLogs.unshift(entry);
    if (b2cTransactionLogs.length > 30) {
      b2cTransactionLogs.pop();
    }
  }
}

function resolveB2cCallbackUrls(customResultUrl?: string, customTimeoutUrl?: string) {
  const rawAppUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
  const base = rawAppUrl.replace(/\/+$/, '');
  const resultUrl =
    (customResultUrl && /^https:\/\/.+/i.test(customResultUrl.trim()) && customResultUrl.trim()) ||
    (process.env.MPESA_B2C_RESULT_URL &&
      /^https:\/\/.+/i.test(process.env.MPESA_B2C_RESULT_URL.trim()) &&
      process.env.MPESA_B2C_RESULT_URL.trim()) ||
    `${base}/api/payments/daraja-b2c-result`;
  const timeoutUrl =
    (customTimeoutUrl && /^https:\/\/.+/i.test(customTimeoutUrl.trim()) && customTimeoutUrl.trim()) ||
    (process.env.MPESA_B2C_TIMEOUT_URL &&
      /^https:\/\/.+/i.test(process.env.MPESA_B2C_TIMEOUT_URL.trim()) &&
      process.env.MPESA_B2C_TIMEOUT_URL.trim()) ||
    `${base}/api/payments/daraja-b2c-timeout`;
  return {
    resultUrl,
    timeoutUrl,
    callbackAuthGated: resultUrl.includes('ais-dev-'),
  };
}

interface SafaricomSubAccountBalance {
  accountName: string;
  currency: string;
  currentBalance: number;
  availableBalance: number;
  unclearedBalance: number;
  reservedBalance: number;
}

interface OrgBalanceQueryLog {
  id: string;
  timestampEat: string;
  createdAt: string;
  shortCode: string;
  identifierType: '4' | '2';
  initiatorName: string;
  environment: string;
  resultUrl: string;
  callbackAuthGated: boolean;
  darajaAccepted: boolean;
  conversationId?: string;
  originatorConversationId: string;
  errorMessage?: string;
  latestStatus: 'pending' | 'completed' | 'failed';
  latestResultCode?: string;
  latestResultDesc?: string;
  transactionId?: string;
  boCompletedTime?: string;
  rawAccountBalance?: string;
  accounts?: SafaricomSubAccountBalance[];
  utilityAvailableBalance?: number;
  workingAvailableBalance?: number;
  receivedAt?: string;
}

const orgBalanceCallbackStore = new Map<string, OrgBalanceQueryLog>();
const orgBalanceQueryLogs: OrgBalanceQueryLog[] = [];
let latestCompletedOrgBalance: OrgBalanceQueryLog | null = null;
const ORG_BALANCE_FILE = path.resolve(process.cwd(), '.data', 'org-balance.json');

function loadPersistedOrgBalance() {
  try {
    if (!fs.existsSync(ORG_BALANCE_FILE)) return;
    const raw = fs.readFileSync(ORG_BALANCE_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as {
      latestCompleted?: OrgBalanceQueryLog | null;
      logs?: OrgBalanceQueryLog[];
    };
    if (parsed.latestCompleted) {
      latestCompletedOrgBalance = parsed.latestCompleted;
    }
    if (Array.isArray(parsed.logs)) {
      orgBalanceQueryLogs.splice(0, orgBalanceQueryLogs.length, ...parsed.logs.slice(0, 20));
    }
  } catch (err) {
    console.warn('Could not load persisted org balance:', (err as Error).message);
  }
}

function persistOrgBalance() {
  try {
    const dir = path.dirname(ORG_BALANCE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${ORG_BALANCE_FILE}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify(
        {
          latestCompleted: latestCompletedOrgBalance,
          logs: orgBalanceQueryLogs.slice(0, 20),
        },
        null,
        2
      ),
      'utf8'
    );
    fs.renameSync(tmp, ORG_BALANCE_FILE);
  } catch (err) {
    console.warn('Could not persist org balance:', (err as Error).message);
  }
}

loadPersistedOrgBalance();

function recordOrgBalanceLog(entry: OrgBalanceQueryLog) {
  const idx = orgBalanceQueryLogs.findIndex(
    (l) => l.originatorConversationId === entry.originatorConversationId
  );
  if (idx >= 0) {
    orgBalanceQueryLogs[idx] = entry;
  } else {
    orgBalanceQueryLogs.unshift(entry);
    if (orgBalanceQueryLogs.length > 20) {
      orgBalanceQueryLogs.pop();
    }
  }
  if (entry.latestStatus === 'completed') {
    latestCompletedOrgBalance = entry;
  }
  persistOrgBalance();
}

function resolveAccountBalanceCallbackUrls(customResultUrl?: string, customTimeoutUrl?: string) {
  const rawAppUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
  const base = rawAppUrl.replace(/\/+$/, '');
  const resultUrl =
    (customResultUrl && /^https:\/\/.+/i.test(customResultUrl.trim()) && customResultUrl.trim()) ||
    (process.env.MPESA_BALANCE_RESULT_URL &&
      /^https:\/\/.+/i.test(process.env.MPESA_BALANCE_RESULT_URL.trim()) &&
      process.env.MPESA_BALANCE_RESULT_URL.trim()) ||
    `${base}/api/payments/daraja-balance-result`;
  const timeoutUrl =
    (customTimeoutUrl && /^https:\/\/.+/i.test(customTimeoutUrl.trim()) && customTimeoutUrl.trim()) ||
    (process.env.MPESA_BALANCE_TIMEOUT_URL &&
      /^https:\/\/.+/i.test(process.env.MPESA_BALANCE_TIMEOUT_URL.trim()) &&
      process.env.MPESA_BALANCE_TIMEOUT_URL.trim()) ||
    `${base}/api/payments/daraja-balance-timeout`;
  return {
    resultUrl,
    timeoutUrl,
    callbackAuthGated: resultUrl.includes('ais-dev-'),
  };
}

function parseSafaricomAccountBalanceString(raw: string): {
  accounts: SafaricomSubAccountBalance[];
  utilityAvailableBalance?: number;
  workingAvailableBalance?: number;
} {
  if (!raw || typeof raw !== 'string') return { accounts: [] };
  const rows = raw
    .split('&')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const parts = segment.split('|').map((p) => p.trim());
      const toNum = (v?: string) => {
        const n = Number(String(v || '0').replace(/,/g, ''));
        return Number.isFinite(n) ? +n.toFixed(2) : 0;
      };
      return {
        accountName: parts[0] || 'Unknown Account',
        currency: parts[1] || 'KES',
        currentBalance: toNum(parts[2]),
        availableBalance: toNum(parts[3] ?? parts[2]),
        unclearedBalance: toNum(parts[4]),
        reservedBalance: toNum(parts[5]),
      };
    });

  const utilityAcc = rows.find((r) => /utility/i.test(r.accountName));
  const workingAcc = rows.find((r) => /working/i.test(r.accountName));

  return {
    accounts: rows,
    utilityAvailableBalance: utilityAcc?.availableBalance,
    workingAvailableBalance: workingAcc?.availableBalance,
  };
}

function encryptSecurityCredential(password: string, certPem: string): string {
  const cleanPem = certPem.replace(/\\n/g, '\n').trim();
  const formattedPem = cleanPem.includes('BEGIN CERTIFICATE')
    ? cleanPem
    : `-----BEGIN CERTIFICATE-----\n${cleanPem}\n-----END CERTIFICATE-----`;
  const encrypted = crypto.publicEncrypt(
    {
      key: formattedPem,
      padding: crypto.constants.RSA_PKCS1_PADDING,
    },
    Buffer.from(password, 'utf8')
  );
  return encrypted.toString('base64');
}

function recordStkLog(entry: StkTransactionLog) {
  const existingIdx = stkTransactionLogs.findIndex(
    (l) => l.checkoutRequestId === entry.checkoutRequestId
  );
  if (existingIdx >= 0) {
    stkTransactionLogs[existingIdx] = entry;
  } else {
    stkTransactionLogs.unshift(entry);
    if (stkTransactionLogs.length > 30) {
      stkTransactionLogs.pop();
    }
  }
}

function resolveCallbackUrl(customCallbackUrl?: string): {
  callbackUrl: string;
  callbackAuthGated: boolean;
} {
  if (customCallbackUrl && /^https:\/\/.+/i.test(customCallbackUrl.trim())) {
    const clean = customCallbackUrl.trim();
    return {
      callbackUrl: clean,
      callbackAuthGated: clean.includes('ais-dev-'),
    };
  }
  if (process.env.MPESA_CALLBACK_URL && /^https:\/\/.+/i.test(process.env.MPESA_CALLBACK_URL.trim())) {
    const clean = process.env.MPESA_CALLBACK_URL.trim();
    return {
      callbackUrl: clean,
      callbackAuthGated: clean.includes('ais-dev-'),
    };
  }
  const rawAppUrl =
    process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
      ? process.env.APP_URL
      : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
  const base = rawAppUrl.replace(/\/+$/, '');
  return {
    callbackUrl: `${base}/api/payments/daraja-ipn`,
    callbackAuthGated: base.includes('ais-dev-'),
  };
}

/**
 * Format phone number to Safaricom standard: 2547XXXXXXXX or 2541XXXXXXXX
 */
function formatSafaricomPhone(phone: string): string {
  let cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('2540')) {
    cleaned = '254' + cleaned.slice(4);
  } else if (cleaned.startsWith('0')) {
    cleaned = '254' + cleaned.slice(1);
  } else if (cleaned.startsWith('7') || cleaned.startsWith('1')) {
    cleaned = '254' + cleaned;
  }
  return cleaned;
}

function isValidKenyanSafaricomPhone(formattedPhone: string): boolean {
  return /^254[71]\d{8}$/.test(formattedPhone);
}

/**
 * Generate Timestamp format YYYYMMDDHHmmss in East Africa Time (EAT, UTC+3)
 * Safaricom Daraja validates timestamps strictly against Africa/Nairobi time.
 */
function getDarajaTimestamp(): string {
  const eatDate = new Date(Date.now() + 3 * 60 * 60 * 1000);
  const year = eatDate.getUTCFullYear();
  const month = String(eatDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(eatDate.getUTCDate()).padStart(2, '0');
  const hours = String(eatDate.getUTCHours()).padStart(2, '0');
  const minutes = String(eatDate.getUTCMinutes()).padStart(2, '0');
  const seconds = String(eatDate.getUTCSeconds()).padStart(2, '0');
  return `${year}${month}${day}${hours}${minutes}${seconds}`;
}

// Cache Daraja OAuth tokens to cut latency in half and avoid rate limits during polling
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

/**
 * Fetch OAuth token from Daraja API (with in-memory caching)
 */
async function getMpesaToken(
  consumerKey = MPESA_CONSUMER_KEY,
  consumerSecret = MPESA_CONSUMER_SECRET,
  baseUrl = DARAJA_BASE_URL,
  forceRefresh = false
): Promise<string> {
  const cacheKey = `${baseUrl}:${consumerKey}`;
  const cached = tokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const res = await fetch(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Daraja OAuth failed (${res.status}): ${errorText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: string };
  const expiresSec = Math.max(120, Number(data.expires_in) || 3599);
  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + expiresSec * 1000,
  });
  return data.access_token;
}

// 1. API Status and configuration check
app.get('/api/mpesa/status', (_req: Request, res: Response) => {
  const { callbackUrl, callbackAuthGated } = resolveCallbackUrl();
  const hasB2cSecurity = Boolean(
    MPESA_B2C_SECURITY_CREDENTIAL || (MPESA_B2C_INITIATOR_PASSWORD && MPESA_B2C_CERT_PEM)
  );
  const hasB2bSecurity = Boolean(
    MPESA_B2B_SECURITY_CREDENTIAL || (MPESA_B2B_INITIATOR_PASSWORD && MPESA_B2B_CERT_PEM)
  );
  const atUser = process.env.AFRICASTALKING_USERNAME || '';
  const atKey = process.env.AFRICASTALKING_API_KEY || '';
  const atEnv =
    (process.env.AFRICASTALKING_ENVIRONMENT || '').toLowerCase() === 'sandbox' ||
    atUser.toLowerCase() === 'sandbox'
      ? 'sandbox'
      : 'production';
  const smsConfigured = Boolean(
    (atKey && atUser) ||
      (process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM_NUMBER)
  );
  const smsProvider = atKey && atUser ? "Africa's Talking" : smsConfigured ? 'Twilio' : null;
  res.json({
    status: 'online',
    shortCode: MPESA_SHORTCODE,
    partyB: MPESA_PARTY_B,
    transactionType:
      MPESA_TRANSACTION_TYPE === 'CustomerBuyGoodsOnline'
        ? 'CustomerBuyGoodsOnline'
        : 'CustomerPayBillOnline',
    environment: MPESA_ENV,
    eatTimestamp: getDarajaTimestamp(),
    callbackUrl,
    callbackAuthGated,
    hasConsumerKey: Boolean(MPESA_CONSUMER_KEY),
    hasConsumerSecret: Boolean(MPESA_CONSUMER_SECRET),
    hasPasskey: Boolean(MPESA_PASSKEY),
    b2cShortCode: MPESA_B2C_SHORTCODE,
    b2cCommandId: MPESA_B2C_COMMAND_ID,
    b2cInitiatorName: MPESA_B2C_INITIATOR_NAME,
    b2cConfigured: Boolean(MPESA_B2C_INITIATOR_NAME && hasB2cSecurity),
    accountBalanceConfigured: Boolean(MPESA_B2C_INITIATOR_NAME && hasB2cSecurity),
    b2bShortCode: MPESA_B2B_SHORTCODE,
    b2bInitiatorName: MPESA_B2B_INITIATOR_NAME,
    b2bConfigured: Boolean(MPESA_B2B_INITIATOR_NAME && hasB2bSecurity),
    smsConfigured,
    smsProvider,
    smsEnvironment: atKey && atUser ? atEnv : null,
    defaultRegisteredPhone: DEFAULT_REGISTERED_PHONE,
    defaultBankPaybill: '247247',
    defaultBankAccount: '0610179711553',
    defaultTillNumber: MPESA_PARTY_B,
    defaultStoreNumber: MPESA_SHORTCODE,
    syncedVaultTotalBalance: ussdService.getVaultState().totalBalance,
    vaultLastSyncedAt: ussdService.getVaultState().lastSyncedAt,
    timestamp: new Date().toISOString(),
  });
});

// 1b. Recent Daraja STK Push diagnostic logs (no secrets exposed)
app.get('/api/mpesa/logs', (_req: Request, res: Response) => {
  res.json({
    logs: stkTransactionLogs,
    callbackCount: stkCallbackStore.size,
  });
});

// 2. Initiate M-Pesa STK Push (Lipa Na M-Pesa Online Deposit)
app.post('/api/mpesa/stkpush', async (req: Request, res: Response) => {
  try {
    const {
      phoneNumber,
      amount,
      accountReference,
      transactionDesc,
      transactionType,
      partyB,
      customCallbackUrl,
      customShortcode,
      customPasskey,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
    } = req.body;

    if (!phoneNumber || amount === undefined || amount === null) {
      return res.status(400).json({ error: 'Phone number and amount are required.' });
    }

    const formattedPhone = formatSafaricomPhone(String(phoneNumber));
    if (!isValidKenyanSafaricomPhone(formattedPhone)) {
      return res.status(400).json({
        error: `Invalid Kenyan mobile number "${phoneNumber}". Use format 07XXXXXXXX, 01XXXXXXXX, or 2547XXXXXXXX.`,
      });
    }

    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 300000) {
      return res.status(400).json({
        error: 'Amount must be between KES 1 and KES 300,000 for M-Pesa STK Push.',
      });
    }

    const shortCode = String(customShortcode || MPESA_SHORTCODE).trim();
    const passkey = String(customPasskey || MPESA_PASSKEY).trim();
    const consumerKey = String(customConsumerKey || MPESA_CONSUMER_KEY).trim();
    const consumerSecret = String(customConsumerSecret || MPESA_CONSUMER_SECRET).trim();
    const env = customEnv || MPESA_ENV;
    const baseUrl =
      env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';

    const resolvedTxType =
      (transactionType || MPESA_TRANSACTION_TYPE) === 'CustomerBuyGoodsOnline'
        ? 'CustomerBuyGoodsOnline'
        : 'CustomerPayBillOnline';
    const resolvedPartyB = String(partyB || MPESA_PARTY_B || shortCode).trim();

    // Safaricom Daraja limits: AccountReference max 12 chars, TransactionDesc max 13 chars
    const safeAccountRef =
      String(accountReference || 'ApexVault')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .slice(0, 12) || 'ApexVault';
    const safeTxDesc =
      String(transactionDesc || 'ApexDeposit')
        .replace(/[^a-zA-Z0-9 ]/g, '')
        .trim()
        .slice(0, 13) || 'ApexDeposit';

    const timestamp = getDarajaTimestamp();
    const password = Buffer.from(`${shortCode}${passkey}${timestamp}`).toString('base64');

    const { callbackUrl, callbackAuthGated } = resolveCallbackUrl(
      typeof customCallbackUrl === 'string' ? customCallbackUrl : undefined
    );

    let token = '';
    let darajaSuccess = false;
    let darajaData: any = null;
    let darajaNotice = '';

    try {
      token = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      const stkPayload = {
        BusinessShortCode: shortCode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: resolvedTxType,
        Amount: numericAmount,
        PartyA: formattedPhone,
        PartyB: resolvedPartyB,
        PhoneNumber: formattedPhone,
        CallBackURL: callbackUrl,
        AccountReference: safeAccountRef,
        TransactionDesc: safeTxDesc,
      };

      let stkResponse = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(stkPayload),
      });

      if (stkResponse.status === 401) {
        token = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        stkResponse = await fetch(`${baseUrl}/mpesa/stkpush/v1/processrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(stkPayload),
        });
      }

      darajaData = await stkResponse.json();
      console.log(
        `Daraja STK Response [${env}] shortcode=${shortCode} partyB=${resolvedPartyB} type=${resolvedTxType} phone=${formattedPhone} code=${darajaData?.ResponseCode ?? stkResponse.status}`
      );

      if (stkResponse.ok && darajaData?.ResponseCode === '0') {
        darajaSuccess = true;
        darajaNotice =
          darajaData.CustomerMessage ||
          `STK Push sent to ${formattedPhone}. Check your phone screen and enter your M-Pesa PIN.`;
      } else {
        darajaNotice =
          darajaData?.errorMessage ||
          darajaData?.ResponseDescription ||
          `Safaricom rejected STK request (HTTP ${stkResponse.status})`;
      }
    } catch (apiErr) {
      console.warn('Daraja direct API call notice:', (apiErr as Error).message);
      darajaNotice = (apiErr as Error).message || 'Could not reach Safaricom Daraja API.';
    }

    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode = `MP-${timestamp.slice(2, 8)}${randomSuffix}`;
    const checkoutRequestId =
      darajaData?.CheckoutRequestID ||
      `ws_CO_${timestamp}_${Math.floor(Math.random() * 900000 + 100000)}`;

    recordStkLog({
      id: referenceCode,
      timestampEat: timestamp,
      createdAt: new Date().toISOString(),
      phone: formattedPhone,
      amount: numericAmount,
      shortCode,
      partyB: resolvedPartyB,
      transactionType: resolvedTxType,
      environment: env,
      callbackUrl,
      callbackAuthGated,
      darajaAccepted: darajaSuccess,
      responseCode: darajaData?.ResponseCode,
      responseDescription: darajaData?.ResponseDescription,
      merchantRequestId: darajaData?.MerchantRequestID,
      checkoutRequestId,
      errorMessage: darajaSuccess ? undefined : darajaNotice,
      latestStatus: darajaSuccess ? 'pending' : 'failed',
      latestResultDesc: darajaNotice,
    });

    return res.json({
      success: darajaSuccess,
      darajaApiExecuted: darajaSuccess,
      darajaError: darajaSuccess ? null : darajaNotice,
      darajaResponse: darajaData,
      referenceCode,
      checkoutRequestId,
      shortCode,
      partyB: resolvedPartyB,
      transactionType: resolvedTxType,
      environment: env,
      eatTimestamp: timestamp,
      callbackUrl,
      callbackAuthGated,
      phone: formattedPhone,
      amount: numericAmount,
      customerMessage: darajaSuccess
        ? `STK Push sent to ${formattedPhone} via Shortcode ${shortCode}. Check your phone screen and enter your M-Pesa PIN.`
        : darajaNotice,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('STK Push Error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to process M-Pesa STK push',
      details: (error as Error).message,
    });
  }
});

// 3. Query STK Push Status (checks callback store first, then queries Daraja live)
app.post('/api/mpesa/query', async (req: Request, res: Response) => {
  try {
    const {
      checkoutRequestId,
      customShortcode,
      customPasskey,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
    } = req.body;

    if (!checkoutRequestId) {
      return res.status(400).json({ error: 'checkoutRequestId is required' });
    }

    // 1. Check if Safaricom already delivered an IPN callback for this CheckoutRequestID
    const callbackRecord = stkCallbackStore.get(checkoutRequestId);
    if (callbackRecord) {
      const isOk = callbackRecord.resultCode === '0';
      return res.json({
        success: true,
        source: 'callback',
        resultCode: callbackRecord.resultCode,
        resultDesc: callbackRecord.resultDesc,
        mpesaReceiptNumber: callbackRecord.mpesaReceiptNumber,
        status: isOk ? 'completed' : 'failed',
      });
    }

    const shortCode = String(customShortcode || MPESA_SHORTCODE).trim();
    const passkey = String(customPasskey || MPESA_PASSKEY).trim();
    const consumerKey = String(customConsumerKey || MPESA_CONSUMER_KEY).trim();
    const consumerSecret = String(customConsumerSecret || MPESA_CONSUMER_SECRET).trim();
    const env = customEnv || MPESA_ENV;
    const baseUrl =
      env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';

    const timestamp = getDarajaTimestamp();
    const password = Buffer.from(`${shortCode}${passkey}${timestamp}`).toString('base64');

    let queryData: any = null;
    try {
      let token = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      let queryRes = await fetch(`${baseUrl}/mpesa/stkpushquery/v1/query`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          BusinessShortCode: shortCode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: checkoutRequestId,
        }),
      });
      if (queryRes.status === 401) {
        token = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        queryRes = await fetch(`${baseUrl}/mpesa/stkpushquery/v1/query`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            BusinessShortCode: shortCode,
            Password: password,
            Timestamp: timestamp,
            CheckoutRequestID: checkoutRequestId,
          }),
        });
      }
      queryData = await queryRes.json();
      console.log(
        `Daraja STK Query [${checkoutRequestId}] status=${queryData?.ResultCode ?? queryData?.errorCode ?? queryRes.status}`
      );
    } catch (qErr) {
      console.warn('Daraja STK query notice:', (qErr as Error).message);
      return res.json({
        success: true,
        source: 'timeout',
        status: 'pending',
        resultDesc: 'Waiting for Safaricom confirmation...',
      });
    }

    const updateLogResult = (
      status: 'pending' | 'completed' | 'failed',
      resultCode?: string,
      resultDesc?: string,
      mpesaReceiptNumber?: string
    ) => {
      const log = stkTransactionLogs.find((l) => l.checkoutRequestId === checkoutRequestId);
      if (log) {
        log.latestStatus = status;
        if (resultCode !== undefined) log.latestResultCode = resultCode;
        if (resultDesc !== undefined) log.latestResultDesc = resultDesc;
        if (mpesaReceiptNumber) log.mpesaReceiptNumber = mpesaReceiptNumber;
      }
    };

    const getQueryHint = (code: string): string | undefined => {
      switch (code) {
        case '9999':
          return 'Safaricom push gateway failed (Code 9999). Ensure no USSD/*334# session is open on the handset, check SIM signal, or switch between Paybill / Buy Goods Till (PartyB) and retry.';
        case '2029':
          return 'Unresolved Reason Type (Code 2029). Shortcode is not enabled for Paybill STK Push alone; switch to Buy Goods Till with your Till Number (PartyB) or request Paybill STK activation from Safaricom.';
        case '2002':
          return 'Agent/Store Number mismatch (Code 2002). Verify Shortcode and Till Number (PartyB).';
        case '1025':
          return 'Temporary Safaricom push gateway error (Code 1025). Wait 10 seconds and retry.';
        case '1037':
          return 'Handset unreachable (DS Timeout 1037). Unlock screen, exit USSD menus, and confirm Safaricom signal.';
        case '11':
          return 'Subscriber number is not registered or active on M-Pesa (Code 11).';
        default:
          return undefined;
      }
    };

    if (queryData && queryData.ResultCode !== undefined && queryData.ResultCode !== null) {
      const codeStr = String(queryData.ResultCode);
      if (codeStr === '0') {
        const desc = queryData.ResultDesc || 'The service request is processed successfully.';
        updateLogResult('completed', '0', desc);
        return res.json({
          success: true,
          source: 'daraja_query',
          resultCode: '0',
          resultDesc: desc,
          darajaQuery: queryData,
          status: 'completed',
        });
      }
      const desc = queryData.ResultDesc || 'Transaction did not complete.';
      updateLogResult('failed', codeStr, desc);
      return res.json({
        success: true,
        source: 'daraja_query',
        resultCode: codeStr,
        resultDesc: desc,
        hint: getQueryHint(codeStr),
        darajaQuery: queryData,
        status: 'failed',
      });
    }

    // errorCode 500.001.1001 can mean either "being processed" (pending) or "does not Exist" (failed)
    const errCode = String(queryData?.errorCode || 'pending');
    const errMsg = String(
      queryData?.errorMessage || 'Waiting for M-Pesa PIN confirmation on your phone...'
    );
    const isNotFound = /does not exist/i.test(errMsg);

    if (isNotFound) {
      updateLogResult('failed', errCode, errMsg);
      return res.json({
        success: true,
        source: 'daraja_query',
        resultCode: errCode,
        resultDesc: errMsg,
        darajaQuery: queryData,
        status: 'failed',
      });
    }

    updateLogResult('pending', errCode, errMsg);
    return res.json({
      success: true,
      source: 'daraja_query',
      resultCode: errCode,
      resultDesc: errMsg,
      darajaQuery: queryData,
      status: 'pending',
    });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// 4. M-Pesa B2C Withdrawal / Payout (Real Safaricom Daraja B2C v3 / v1)
app.post('/api/mpesa/withdraw', async (req: Request, res: Response) => {
  try {
    const {
      phoneNumber,
      amount,
      remarks,
      occasion,
      customB2cShortcode,
      customInitiatorName,
      customSecurityCredential,
      customInitiatorPassword,
      customCertPem,
      customCommandId,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
      customResultUrl,
      customTimeoutUrl,
      simulateOnly,
    } = req.body;

    if (!phoneNumber || amount === undefined || amount === null) {
      return res.status(400).json({ error: 'Phone number and withdrawal amount are required.' });
    }

    const formattedPhone = formatSafaricomPhone(String(phoneNumber));
    if (!isValidKenyanSafaricomPhone(formattedPhone)) {
      return res.status(400).json({
        error: `Invalid Kenyan mobile number "${phoneNumber}". Use format 07XXXXXXXX, 01XXXXXXXX, or 2547XXXXXXXX.`,
      });
    }

    const numericAmount = Math.round(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount < 1 || numericAmount > 250000) {
      return res.status(400).json({
        error: 'M-Pesa B2C withdrawal amount must be between KES 1 and KES 250,000.',
      });
    }

    const timestamp = getDarajaTimestamp();
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode = `MP-B2C${timestamp.slice(4, 8)}${randomSuffix}`;

    if (simulateOnly === true) {
      return res.json({
        success: true,
        darajaApiExecuted: false,
        simulated: true,
        referenceCode,
        shortCode: MPESA_B2C_SHORTCODE,
        phone: formattedPhone,
        amount: numericAmount,
        status: 'completed',
        message: `Demo ledger withdrawal of KES ${numericAmount} recorded for ${formattedPhone}.`,
        timestamp: new Date().toISOString(),
      });
    }

    const b2cShortCode = String(customB2cShortcode || MPESA_B2C_SHORTCODE).trim();
    const initiatorName = String(customInitiatorName || MPESA_B2C_INITIATOR_NAME).trim();
    const env = customEnv || MPESA_ENV;
    const baseUrl =
      env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';
    const commandId = ['BusinessPayment', 'SalaryPayment', 'PromotionPayment'].includes(
      String(customCommandId || MPESA_B2C_COMMAND_ID)
    )
      ? String(customCommandId || MPESA_B2C_COMMAND_ID)
      : 'BusinessPayment';

    let securityCredential = String(
      customSecurityCredential || MPESA_B2C_SECURITY_CREDENTIAL
    ).trim();

    if (!securityCredential) {
      const rawPassword = String(customInitiatorPassword || MPESA_B2C_INITIATOR_PASSWORD).trim();
      const rawCert = String(customCertPem || MPESA_B2C_CERT_PEM).trim();
      if (rawPassword && rawCert) {
        try {
          securityCredential = encryptSecurityCredential(rawPassword, rawCert);
        } catch (certErr) {
          return res.status(400).json({
            success: false,
            darajaApiExecuted: false,
            error: `Failed to encrypt Initiator Password with Certificate PEM: ${(certErr as Error).message}`,
          });
        }
      }
    }

    if (!initiatorName || !securityCredential) {
      return res.status(400).json({
        success: false,
        b2cConfigured: false,
        darajaApiExecuted: false,
        error:
          'Safaricom M-Pesa B2C payout credentials (InitiatorName and SecurityCredential) are not configured. Enter your M-Pesa Portal B2C API Operator Initiator Name & SecurityCredential in B2C Settings (or set MPESA_B2C_INITIATOR_NAME and MPESA_B2C_SECURITY_CREDENTIAL) to send real money to your phone.',
      });
    }

    const consumerKey = String(
      customConsumerKey || MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY
    ).trim();
    const consumerSecret = String(
      customConsumerSecret || MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET
    ).trim();

    const { resultUrl, timeoutUrl, callbackAuthGated } = resolveB2cCallbackUrls(
      typeof customResultUrl === 'string' ? customResultUrl : undefined,
      typeof customTimeoutUrl === 'string' ? customTimeoutUrl : undefined
    );

    const originatorConversationId = crypto.randomUUID();
    const safeRemarks =
      String(remarks || 'Apex Vault Withdrawal')
        .replace(/[^a-zA-Z0-9 .,-]/g, '')
        .trim()
        .slice(0, 100) || 'Apex Vault Withdrawal';
    const safeOccasion =
      String(occasion || 'Withdrawal')
        .replace(/[^a-zA-Z0-9 .,-]/g, '')
        .trim()
        .slice(0, 100) || 'Withdrawal';

    let darajaData: any = null;
    let darajaSuccess = false;
    let darajaNotice = '';

    try {
      let token = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      const b2cPayloadV3 = {
        OriginatorConversationID: originatorConversationId,
        InitiatorName: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: commandId,
        Amount: numericAmount,
        PartyA: b2cShortCode,
        PartyB: formattedPhone,
        Remarks: safeRemarks,
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
        Occasion: safeOccasion,
      };

      let b2cRes = await fetch(`${baseUrl}/mpesa/b2c/v3/paymentrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(b2cPayloadV3),
      });

      if (b2cRes.status === 401) {
        token = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        b2cRes = await fetch(`${baseUrl}/mpesa/b2c/v3/paymentrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(b2cPayloadV3),
        });
      }

      if (b2cRes.status === 404) {
        const { OriginatorConversationID: _omit, ...b2cPayloadV1 } = b2cPayloadV3;
        b2cRes = await fetch(`${baseUrl}/mpesa/b2c/v1/paymentrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(b2cPayloadV1),
        });
      }

      darajaData = await b2cRes.json();
      console.log(
        `Daraja B2C Response [${env}] shortcode=${b2cShortCode} phone=${formattedPhone} cmd=${commandId} code=${darajaData?.ResponseCode ?? b2cRes.status}`
      );

      if (b2cRes.ok && darajaData?.ResponseCode === '0') {
        darajaSuccess = true;
        darajaNotice =
          darajaData.ResponseDescription ||
          `KES ${numericAmount} B2C payout accepted by Safaricom for ${formattedPhone}.`;
      } else {
        darajaNotice =
          darajaData?.errorMessage ||
          darajaData?.ResponseDescription ||
          `Safaricom rejected B2C payout (HTTP ${b2cRes.status})`;
      }
    } catch (b2cErr) {
      darajaNotice = (b2cErr as Error).message || 'Failed to reach Safaricom Daraja B2C API.';
    }

    const conversationId = darajaData?.ConversationID || '';
    const returnedOriginatorId =
      darajaData?.OriginatorConversationID || originatorConversationId;

    recordB2cLog({
      id: referenceCode,
      timestampEat: timestamp,
      createdAt: new Date().toISOString(),
      phone: formattedPhone,
      amount: numericAmount,
      b2cShortCode,
      commandId,
      initiatorName,
      environment: env,
      resultUrl,
      darajaAccepted: darajaSuccess,
      conversationId,
      originatorConversationId: returnedOriginatorId,
      errorMessage: darajaSuccess ? undefined : darajaNotice,
      latestStatus: darajaSuccess ? 'pending' : 'failed',
      latestResultDesc: darajaNotice,
    });

    if (!darajaSuccess) {
      return res.status(400).json({
        success: false,
        b2cConfigured: true,
        darajaApiExecuted: false,
        error: darajaNotice,
        darajaResponse: darajaData,
        shortCode: b2cShortCode,
        phone: formattedPhone,
        amount: numericAmount,
      });
    }

    return res.json({
      success: true,
      b2cConfigured: true,
      darajaApiExecuted: true,
      referenceCode,
      conversationId,
      originatorConversationId: returnedOriginatorId,
      shortCode: b2cShortCode,
      phone: formattedPhone,
      amount: numericAmount,
      callbackAuthGated,
      status: 'processing',
      message: `KES ${numericAmount} B2C payout accepted by Safaricom for ${formattedPhone} from Shortcode ${b2cShortCode}.`,
      darajaResponse: darajaData,
      remarks: safeRemarks,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message });
  }
});

// 4b. Check B2C payout callback status
app.post('/api/mpesa/b2c-status', (req: Request, res: Response) => {
  const { conversationId, originatorConversationId } = req.body || {};
  const record =
    (conversationId && b2cCallbackStore.get(String(conversationId))) ||
    (originatorConversationId && b2cCallbackStore.get(String(originatorConversationId)));

  if (!record) {
    return res.json({
      success: true,
      status: 'pending',
      resultDesc: 'Waiting for Safaricom B2C confirmation callback...',
    });
  }

  return res.json({
    success: true,
    status: record.resultCode === '0' ? 'completed' : 'failed',
    resultCode: record.resultCode,
    resultDesc: record.resultDesc,
    mpesaReceiptNumber: record.transactionId,
    receiverName: record.receiverName,
  });
});

app.get('/api/mpesa/b2c-logs', (_req: Request, res: Response) => {
  res.json({
    logs: b2cTransactionLogs,
    callbackCount: b2cCallbackStore.size,
  });
});

// 4c. Safaricom B2C Result & Timeout IPN Callbacks
function handleB2cResultCallback(req: Request, res: Response) {
  try {
    const result = req.body?.Result;
    if (result) {
      const conversationId = String(result.ConversationID || '');
      const originatorId = String(result.OriginatorConversationID || '');
      const resultCode = String(result.ResultCode ?? '');
      const resultDesc = String(result.ResultDesc || '');
      const transactionId = result.TransactionID ? String(result.TransactionID) : undefined;
      const params: Array<{ Key: string; Value?: unknown }> =
        result.ResultParameters?.ResultParameter || [];
      const getParam = (k: string) => params.find((p) => p.Key === k)?.Value;
      const receiverName = getParam('ReceiverPartyPublicName')
        ? String(getParam('ReceiverPartyPublicName'))
        : undefined;
      const amount = getParam('TransactionAmount') ? Number(getParam('TransactionAmount')) : undefined;

      const record: B2cCallbackRecord = {
        conversationId,
        originatorConversationId: originatorId,
        resultCode,
        resultDesc,
        transactionId,
        amount,
        receiverName,
        receivedAt: new Date().toISOString(),
      };
      if (conversationId) b2cCallbackStore.set(conversationId, record);
      if (originatorId) b2cCallbackStore.set(originatorId, record);

      const log = b2cTransactionLogs.find(
        (l) =>
          (conversationId && l.conversationId === conversationId) ||
          (originatorId && l.originatorConversationId === originatorId)
      );
      if (log) {
        log.latestStatus = resultCode === '0' ? 'completed' : 'failed';
        log.latestResultCode = resultCode;
        log.latestResultDesc = resultDesc;
        if (transactionId) log.mpesaReceiptNumber = transactionId;
      }

      if (resultCode === '0' && log) {
        const b2cRef = transactionId || log.id;
        const formattedAmt = Number(amount || log.amount || 0).toLocaleString('en-KE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        const smsText = `${b2cRef} Confirmed. KES ${formattedAmt} withdrawn from Kenyatta & Apex Vault to +${log.phone} on ${formatEatSmsDateTime()}.`;
        void tryDispatchMobileSmsConfirmation(log.phone || DEFAULT_REGISTERED_PHONE, smsText, {
          deduplicationKey: `b2c:${originatorId || conversationId || b2cRef}`,
          kind: 'withdrawal',
          referenceCode: b2cRef,
        });
      }

      if (typeof ussdService !== 'undefined') {
        void ussdService.handleDarajaB2cOutcome(
          conversationId,
          originatorId,
          resultCode,
          resultDesc,
          transactionId
        );
      }
    }
  } catch (err) {
    console.warn('B2C callback parse notice:', (err as Error).message);
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}

app.post('/api/payments/daraja-b2c-result', handleB2cResultCallback);
app.post('/api/payments/daraja-b2c-timeout', handleB2cResultCallback);

// 4d. Safaricom Daraja Organization Account Balance API (/mpesa/accountbalance/v1/query)
app.post('/api/mpesa/account-balance', async (req: Request, res: Response) => {
  try {
    const {
      shortCode,
      identifierType,
      remarks,
      customInitiatorName,
      customSecurityCredential,
      customInitiatorPassword,
      customCertPem,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
      customResultUrl,
      customTimeoutUrl,
    } = req.body || {};

    const resolvedShortCode = String(shortCode || MPESA_B2C_SHORTCODE || MPESA_SHORTCODE).trim();
    const resolvedIdentifierType: '4' | '2' = String(identifierType) === '2' ? '2' : '4';
    const initiatorName = String(customInitiatorName || MPESA_B2C_INITIATOR_NAME).trim();
    const env = customEnv || MPESA_ENV;
    const baseUrl =
      env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';

    let securityCredential = String(
      customSecurityCredential || MPESA_B2C_SECURITY_CREDENTIAL
    ).trim();

    if (!securityCredential) {
      const rawPassword = String(customInitiatorPassword || MPESA_B2C_INITIATOR_PASSWORD).trim();
      const rawCert = String(customCertPem || MPESA_B2C_CERT_PEM).trim();
      if (rawPassword && rawCert) {
        try {
          securityCredential = encryptSecurityCredential(rawPassword, rawCert);
        } catch (certErr) {
          return res.status(400).json({
            success: false,
            balanceApiConfigured: false,
            error: `Failed to encrypt Initiator Password with Certificate PEM: ${(certErr as Error).message}`,
          });
        }
      }
    }

    if (!initiatorName || !securityCredential) {
      return res.status(400).json({
        success: false,
        balanceApiConfigured: false,
        error:
          'Safaricom Account Balance API credentials (Initiator Name and SecurityCredential) are not configured. Enter your M-Pesa Org Portal API Operator credentials (or set MPESA_B2C_INITIATOR_NAME and MPESA_B2C_SECURITY_CREDENTIAL) to query your live Safaricom Organization Utility float.',
      });
    }

    const consumerKey = String(
      customConsumerKey || MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY
    ).trim();
    const consumerSecret = String(
      customConsumerSecret || MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET
    ).trim();

    const { resultUrl, timeoutUrl, callbackAuthGated } = resolveAccountBalanceCallbackUrls(
      typeof customResultUrl === 'string' ? customResultUrl : undefined,
      typeof customTimeoutUrl === 'string' ? customTimeoutUrl : undefined
    );

    const timestamp = getDarajaTimestamp();
    const queryId = `ORG-BAL-${timestamp.slice(4, 10)}-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;
    const safeRemarks =
      String(remarks || 'Apex Vault Utility Float Check')
        .replace(/[^a-zA-Z0-9 .,-]/g, '')
        .trim()
        .slice(0, 100) || 'Apex Vault Utility Float Check';

    let darajaData: any = null;
    let darajaSuccess = false;
    let darajaNotice = '';

    try {
      let token = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      const balancePayload = {
        Initiator: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: 'AccountBalance',
        PartyA: resolvedShortCode,
        IdentifierType: resolvedIdentifierType,
        Remarks: safeRemarks,
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
      };

      let balRes = await fetch(`${baseUrl}/mpesa/accountbalance/v1/query`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(balancePayload),
      });

      if (balRes.status === 401) {
        token = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        balRes = await fetch(`${baseUrl}/mpesa/accountbalance/v1/query`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(balancePayload),
        });
      }

      darajaData = await balRes.json();
      console.log(
        `Daraja AccountBalance Response [${env}] partyA=${resolvedShortCode} type=${resolvedIdentifierType} code=${darajaData?.ResponseCode ?? balRes.status}`
      );

      if (balRes.ok && darajaData?.ResponseCode === '0') {
        darajaSuccess = true;
        darajaNotice =
          darajaData.ResponseDescription ||
          `Account Balance query accepted by Safaricom for Shortcode ${resolvedShortCode}. Waiting for Safaricom callback result...`;
      } else {
        darajaNotice =
          darajaData?.errorMessage ||
          darajaData?.ResponseDescription ||
          `Safaricom rejected Account Balance query (HTTP ${balRes.status})`;
      }
    } catch (err) {
      darajaNotice =
        (err as Error).message || 'Failed to reach Safaricom Daraja Account Balance API.';
    }

    const conversationId = darajaData?.ConversationID || '';
    const originatorConversationId =
      darajaData?.OriginatorConversationID || `BAL-${crypto.randomUUID()}`;

    const entry: OrgBalanceQueryLog = {
      id: queryId,
      timestampEat: timestamp,
      createdAt: new Date().toISOString(),
      shortCode: resolvedShortCode,
      identifierType: resolvedIdentifierType,
      initiatorName,
      environment: env,
      resultUrl,
      callbackAuthGated,
      darajaAccepted: darajaSuccess,
      conversationId,
      originatorConversationId,
      errorMessage: darajaSuccess ? undefined : darajaNotice,
      latestStatus: darajaSuccess ? 'pending' : 'failed',
      latestResultDesc: darajaNotice,
    };
    recordOrgBalanceLog(entry);

    if (!darajaSuccess) {
      return res.status(400).json({
        success: false,
        balanceApiConfigured: true,
        error: darajaNotice,
        darajaResponse: darajaData,
        shortCode: resolvedShortCode,
      });
    }

    return res.json({
      success: true,
      balanceApiConfigured: true,
      queryId,
      conversationId,
      originatorConversationId,
      shortCode: resolvedShortCode,
      identifierType: resolvedIdentifierType,
      environment: env,
      resultUrl,
      callbackAuthGated,
      status: 'pending',
      message: darajaNotice,
      darajaResponse: darajaData,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: (err as Error).message || 'Account Balance query failed.',
    });
  }
});

app.post('/api/mpesa/account-balance-status', (req: Request, res: Response) => {
  const { conversationId, originatorConversationId } = req.body || {};
  const record =
    (conversationId && orgBalanceCallbackStore.get(String(conversationId))) ||
    (originatorConversationId && orgBalanceCallbackStore.get(String(originatorConversationId))) ||
    orgBalanceQueryLogs.find(
      (l) =>
        (conversationId && l.conversationId === String(conversationId)) ||
        (originatorConversationId &&
          l.originatorConversationId === String(originatorConversationId))
    );

  if (!record || record.latestStatus === 'pending') {
    return res.json({
      success: true,
      status: 'pending',
      resultDesc:
        'Waiting for Safaricom Account Balance callback on ResultURL (/api/payments/daraja-balance-result)...',
    });
  }

  return res.json({
    success: true,
    status: record.latestStatus,
    resultCode: record.latestResultCode,
    resultDesc: record.latestResultDesc,
    transactionId: record.transactionId,
    boCompletedTime: record.boCompletedTime,
    accounts: record.accounts || [],
    utilityAvailableBalance: record.utilityAvailableBalance,
    workingAvailableBalance: record.workingAvailableBalance,
    rawAccountBalance: record.rawAccountBalance,
    receivedAt: record.receivedAt,
  });
});

app.get('/api/mpesa/account-balance/latest', (_req: Request, res: Response) => {
  const hasB2cSecurity = Boolean(
    MPESA_B2C_SECURITY_CREDENTIAL || (MPESA_B2C_INITIATOR_PASSWORD && MPESA_B2C_CERT_PEM)
  );
  const { resultUrl, callbackAuthGated } = resolveAccountBalanceCallbackUrls();
  res.json({
    configured: Boolean(MPESA_B2C_INITIATOR_NAME && hasB2cSecurity),
    shortCode: MPESA_B2C_SHORTCODE,
    defaultTillNumber: MPESA_PARTY_B,
    initiatorName: MPESA_B2C_INITIATOR_NAME,
    environment: MPESA_ENV,
    resultUrl,
    callbackAuthGated,
    latestCompleted: latestCompletedOrgBalance,
    recentQueries: orgBalanceQueryLogs.slice(0, 10),
  });
});

function handleAccountBalanceCallback(req: Request, res: Response) {
  console.log('Received Safaricom Account Balance Callback:', JSON.stringify(req.body, null, 2));
  try {
    const result = req.body?.Result;
    if (result) {
      const conversationId = String(result.ConversationID || '');
      const originatorId = String(result.OriginatorConversationID || '');
      const resultCode = String(result.ResultCode ?? '');
      const resultDesc = String(result.ResultDesc || '');
      const transactionId = result.TransactionID ? String(result.TransactionID) : undefined;
      const params: Array<{ Key: string; Value?: unknown }> =
        result.ResultParameters?.ResultParameter || [];
      const getParam = (k: string) => params.find((p) => p.Key === k)?.Value;
      const rawAccountBalance = getParam('AccountBalance')
        ? String(getParam('AccountBalance'))
        : undefined;
      const boCompletedTime = getParam('BOCompletedTime')
        ? String(getParam('BOCompletedTime'))
        : undefined;

      const parsed = rawAccountBalance
        ? parseSafaricomAccountBalanceString(rawAccountBalance)
        : { accounts: [] };

      const existing = orgBalanceQueryLogs.find(
        (l) =>
          (conversationId && l.conversationId === conversationId) ||
          (originatorId && l.originatorConversationId === originatorId)
      );

      const updatedEntry: OrgBalanceQueryLog = {
        ...(existing || {
          id: `ORG-BAL-${Date.now()}`,
          timestampEat: getDarajaTimestamp(),
          createdAt: new Date().toISOString(),
          shortCode: MPESA_B2C_SHORTCODE,
          identifierType: '4' as const,
          initiatorName: MPESA_B2C_INITIATOR_NAME || 'SafaricomAPI',
          environment: MPESA_ENV,
          resultUrl: resolveAccountBalanceCallbackUrls().resultUrl,
          callbackAuthGated: false,
          darajaAccepted: true,
          originatorConversationId: originatorId || conversationId,
        }),
        conversationId: conversationId || existing?.conversationId,
        originatorConversationId:
          originatorId || existing?.originatorConversationId || conversationId,
        latestStatus: resultCode === '0' ? 'completed' : 'failed',
        latestResultCode: resultCode,
        latestResultDesc: resultDesc,
        transactionId,
        boCompletedTime,
        rawAccountBalance,
        accounts: parsed.accounts,
        utilityAvailableBalance: parsed.utilityAvailableBalance,
        workingAvailableBalance: parsed.workingAvailableBalance,
        receivedAt: new Date().toISOString(),
      };

      if (conversationId) orgBalanceCallbackStore.set(conversationId, updatedEntry);
      if (originatorId) orgBalanceCallbackStore.set(originatorId, updatedEntry);
      recordOrgBalanceLog(updatedEntry);

      if (typeof ussdService !== 'undefined') {
        ussdService.broadcastCustomEvent('org_balance_update', updatedEntry);
      }
    }
  } catch (err) {
    console.warn('Account Balance callback parse notice:', (err as Error).message);
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}

app.post('/api/payments/daraja-balance-result', handleAccountBalanceCallback);
app.post('/api/payments/daraja-balance-timeout', handleAccountBalanceCallback);

// 5. Webhook Callback endpoint for Safaricom IPN (primary + legacy path)
function handleDarajaCallback(req: Request, res: Response) {
  console.log('Received Safaricom IPN Callback:', JSON.stringify(req.body, null, 2));
  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (stkCallback?.CheckoutRequestID) {
      const items: Array<{ Name: string; Value?: unknown }> =
        stkCallback.CallbackMetadata?.Item || [];
      const getMeta = (name: string) => items.find((i) => i.Name === name)?.Value;
      const receipt = getMeta('MpesaReceiptNumber')
        ? String(getMeta('MpesaReceiptNumber'))
        : undefined;
      const resultCodeStr = String(stkCallback.ResultCode);
      const resultDescStr = String(stkCallback.ResultDesc || '');

      stkCallbackStore.set(stkCallback.CheckoutRequestID, {
        checkoutRequestId: stkCallback.CheckoutRequestID,
        merchantRequestId: stkCallback.MerchantRequestID,
        resultCode: resultCodeStr,
        resultDesc: resultDescStr,
        mpesaReceiptNumber: receipt,
        amount: getMeta('Amount') ? Number(getMeta('Amount')) : undefined,
        phoneNumber: getMeta('PhoneNumber') ? String(getMeta('PhoneNumber')) : undefined,
        receivedAt: new Date().toISOString(),
      });

      const log = stkTransactionLogs.find(
        (l) => l.checkoutRequestId === stkCallback.CheckoutRequestID
      );
      if (log) {
        log.latestStatus = resultCodeStr === '0' ? 'completed' : 'failed';
        log.latestResultCode = resultCodeStr;
        log.latestResultDesc = resultDescStr;
        if (receipt) log.mpesaReceiptNumber = receipt;
      }

      if (resultCodeStr === '0') {
        const depositPhone =
          (getMeta('PhoneNumber') ? String(getMeta('PhoneNumber')) : '') ||
          log?.phone ||
          DEFAULT_REGISTERED_PHONE;
        const depositAmt = Number(getMeta('Amount') || log?.amount || 0).toLocaleString('en-KE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        const finalRef = receipt || log?.id || stkCallback.CheckoutRequestID;
        const smsText = `${finalRef} Confirmed. You have received KES ${depositAmt} via M-Pesa Till ${MPESA_PARTY_B} into Kenyatta & Apex Vault on ${formatEatSmsDateTime()}.`;
        void tryDispatchMobileSmsConfirmation(depositPhone, smsText, {
          deduplicationKey: `stk:${stkCallback.CheckoutRequestID}`,
          kind: 'deposit',
          referenceCode: finalRef,
        });
      }

      if (typeof ussdService !== 'undefined') {
        void ussdService.handleDarajaStkOutcome(
          stkCallback.CheckoutRequestID,
          resultCodeStr,
          resultDescStr,
          receipt
        );
      }
    }
  } catch (cbErr) {
    console.error('Error parsing M-Pesa callback:', cbErr);
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}

app.post('/api/payments/daraja-ipn', handleDarajaCallback);
app.post('/api/mpesa/callback', handleDarajaCallback);

// 6. Kenyatta & Apex Vault -> Kenyan Bank Account Transfer Settlement (Daraja B2B Paybill + Optional SMS)
interface BankTransferRecord {
  id: string;
  referenceCode: string;
  mobileTransactionCode?: string;
  sourceAccountName: string;
  bankName: string;
  bankPaybill: string;
  accountNumber: string;
  routingCode: string;
  accountHolder: string;
  amount: number;
  fee: number;
  netAmount: number;
  currency: string;
  notifyPhone?: string;
  settlementMode: 'daraja_b2b' | 'ledger_only';
  liveSettlementExecuted: boolean;
  mobileSmsSent: boolean;
  settlementNotice: string;
  conversationId?: string;
  originatorConversationId?: string;
  notes?: string;
  status: 'completed' | 'failed';
  timestamp: string;
}

const bankTransferLogs: BankTransferRecord[] = [];
const b2bCallbackStore = new Map<
  string,
  {
    conversationId: string;
    originatorConversationId: string;
    resultCode: string;
    resultDesc: string;
    transactionId?: string;
    receivedAt: string;
  }
>();

interface SmsDeliveryLog {
  id: string;
  phone: string;
  message: string;
  provider: string;
  environment: 'sandbox' | 'production';
  sent: boolean;
  deduplicated?: boolean;
  messageId?: string;
  statusCode?: number;
  deliveryStatus: string;
  dlrStatus?: string;
  dlrReason?: string;
  cost?: string;
  detail?: string;
  deduplicationKey?: string;
  referenceCode?: string;
  kind?: string;
  timestamp: string;
}

const smsDeliveryLogs: SmsDeliveryLog[] = [];
const smsDedupeStore = new Map<string, SmsDeliveryLog>();
const inFlightSmsKeys = new Set<string>();

function recordSmsLog(entry: SmsDeliveryLog) {
  smsDeliveryLogs.unshift(entry);
  if (smsDeliveryLogs.length > 50) {
    smsDeliveryLogs.pop();
  }
}

async function tryDispatchMobileSmsConfirmation(
  phone: string,
  message: string,
  options?: {
    deduplicationKey?: string;
    kind?: string;
    referenceCode?: string;
    senderId?: string;
  }
): Promise<{
  sent: boolean;
  deduplicated?: boolean;
  provider?: string;
  environment?: 'sandbox' | 'production';
  messageId?: string;
  statusCode?: number;
  deliveryStatus?: string;
  cost?: string;
  detail?: string;
  timestamp?: string;
}> {
  const formatted = formatSafaricomPhone(phone);
  if (!isValidKenyanSafaricomPhone(formatted)) {
    return {
      sent: false,
      deliveryStatus: 'InvalidPhone',
      detail: 'No valid Kenyan mobile phone provided for SMS.',
    };
  }
  const e164Phone = `+${formatted}`;
  const dedupKey = options?.deduplicationKey?.trim();

  if (dedupKey) {
    const existing = smsDedupeStore.get(dedupKey);
    if (existing) {
      console.log(`SMS Deduplicated [${dedupKey}] -> ${e164Phone} (MsgID=${existing.messageId || 'n/a'})`);
      return {
        sent: true,
        deduplicated: true,
        provider: existing.provider,
        environment: existing.environment,
        messageId: existing.messageId,
        statusCode: existing.statusCode,
        deliveryStatus: existing.deliveryStatus,
        cost: existing.cost,
        detail: `Duplicate prevented — already sent (${existing.deliveryStatus})`,
        timestamp: existing.timestamp,
      };
    }
    if (inFlightSmsKeys.has(dedupKey)) {
      return {
        sent: false,
        deduplicated: true,
        deliveryStatus: 'InFlightSuppressed',
        detail: 'Duplicate SMS prevented while dispatch is already in progress.',
      };
    }
    inFlightSmsKeys.add(dedupKey);
  }

  try {
    // 1. Africa's Talking SMS (supports both Production & Sandbox)
    const atKey = (process.env.AFRICASTALKING_API_KEY || '').trim();
    const atUser = (process.env.AFRICASTALKING_USERNAME || '').trim();
    if (atKey && atUser) {
      const atEnv: 'sandbox' | 'production' =
        (process.env.AFRICASTALKING_ENVIRONMENT || '').trim().toLowerCase() === 'sandbox' ||
        atUser.toLowerCase() === 'sandbox'
          ? 'sandbox'
          : 'production';
      const atEndpoint =
        atEnv === 'sandbox'
          ? 'https://api.sandbox.africastalking.com/version1/messaging'
          : 'https://api.africastalking.com/version1/messaging';

      try {
        const form = new URLSearchParams({
          username: atUser,
          to: e164Phone,
          message,
        });
        const effectiveSenderId = (
          options?.senderId ||
          process.env.AFRICASTALKING_SENDER_ID ||
          ''
        ).trim();
        if (effectiveSenderId) {
          form.set('from', effectiveSenderId);
        }
        const smsRes = await fetch(atEndpoint, {
          method: 'POST',
          headers: {
            apiKey: atKey,
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(15000),
        });
        const rawText = await smsRes.text();
        let smsJson: any = null;
        try {
          smsJson = JSON.parse(rawText);
        } catch {
          // plain-text error from AT (e.g. authentication error)
        }

        const recipient = smsJson?.SMSMessageData?.Recipients?.[0];
        const statusCode = recipient?.statusCode !== undefined ? Number(recipient.statusCode) : undefined;
        const recipientStatus = String(recipient?.status || '');
        const summaryMsg = String(smsJson?.SMSMessageData?.Message || '');
        const ok =
          smsRes.ok &&
          ([100, 101, 102].includes(Number(statusCode)) ||
            /Success|Sent|Queued|Processed/i.test(recipientStatus));

        const deliveryStatus = recipientStatus || (ok ? 'Sent' : summaryMsg || rawText.slice(0, 100) || `HTTP ${smsRes.status}`);
        let diagnosticDetail = summaryMsg || deliveryStatus;
        if (!ok && (statusCode === 406 || /UserInBlacklist/i.test(deliveryStatus))) {
          diagnosticDetail =
            `UserInBlacklist (Code 406): Safaricom/Africa's Talking blocked SMS to ${e164Phone} on the default shared route because the line opted out of promotional/bulk SMS (DND). On ${e164Phone}, dial *456*9# → Option 5 (Marketing messages) → Option 5 (Activate all promo messages), OR request blacklist removal / an approved transactional Sender ID (AFRICASTALKING_SENDER_ID) from Africa's Talking.`;
        } else if (!ok && statusCode === 405) {
          diagnosticDetail = `InvalidSenderId (Code 405): Check AFRICASTALKING_SENDER_ID in .env.`;
        } else if (!ok && (statusCode === 403 || statusCode === 404 || statusCode === 500 || statusCode === 501 || statusCode === 502)) {
          diagnosticDetail = `${deliveryStatus} (Code ${statusCode}): Check Africa's Talking production wallet balance and account permissions for username "${atUser}".`;
        }
        const nowIso = new Date().toISOString();

        console.log(
          `Africa's Talking SMS [${atEnv}] to=${e164Phone} http=${smsRes.status} code=${statusCode ?? '-'} status=${deliveryStatus} msgId=${recipient?.messageId || '-'} cost=${recipient?.cost || '-'}`
        );

        const logEntry: SmsDeliveryLog = {
          id: `SMS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          phone: e164Phone,
          message,
          provider: "Africa's Talking",
          environment: atEnv,
          sent: ok,
          messageId: recipient?.messageId,
          statusCode,
          deliveryStatus,
          cost: recipient?.cost,
          detail: diagnosticDetail,
          deduplicationKey: dedupKey,
          referenceCode: options?.referenceCode,
          kind: options?.kind,
          timestamp: nowIso,
        };
        recordSmsLog(logEntry);
        if (ok && dedupKey) {
          smsDedupeStore.set(dedupKey, logEntry);
        }

        if (ok) {
          return {
            sent: true,
            provider: "Africa's Talking",
            environment: atEnv,
            messageId: recipient?.messageId,
            statusCode,
            deliveryStatus,
            cost: recipient?.cost,
            detail: diagnosticDetail,
            timestamp: nowIso,
          };
        }
        return {
          sent: false,
          provider: "Africa's Talking",
          environment: atEnv,
          messageId: recipient?.messageId,
          statusCode,
          deliveryStatus,
          cost: recipient?.cost,
          detail: diagnosticDetail,
          timestamp: nowIso,
        };
      } catch (err) {
        const nowIso = new Date().toISOString();
        const errMsg = (err as Error).message;
        recordSmsLog({
          id: `SMS-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          phone: e164Phone,
          message,
          provider: "Africa's Talking",
          environment: atEnv,
          sent: false,
          deliveryStatus: 'NetworkError',
          detail: errMsg,
          deduplicationKey: dedupKey,
          referenceCode: options?.referenceCode,
          kind: options?.kind,
          timestamp: nowIso,
        });
        return {
          sent: false,
          provider: "Africa's Talking",
          environment: atEnv,
          deliveryStatus: 'NetworkError',
          detail: errMsg,
          timestamp: nowIso,
        };
      }
    }

    // 2. Twilio SMS
    const twSid = process.env.TWILIO_ACCOUNT_SID;
    const twToken = process.env.TWILIO_AUTH_TOKEN;
    const twFrom = process.env.TWILIO_FROM_NUMBER;
    if (twSid && twToken && twFrom) {
      try {
        const form = new URLSearchParams({
          To: e164Phone,
          From: twFrom,
          Body: message,
        });
        const auth = Buffer.from(`${twSid}:${twToken}`).toString('base64');
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twSid}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${auth}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
            signal: AbortSignal.timeout(12000),
          }
        );
        if (twRes.ok) {
          const twData = (await twRes.json()) as { sid?: string; status?: string };
          const nowIso = new Date().toISOString();
          const logEntry: SmsDeliveryLog = {
            id: `SMS-${Date.now()}`,
            phone: e164Phone,
            message,
            provider: 'Twilio',
            environment: 'production',
            sent: true,
            messageId: twData.sid,
            deliveryStatus: twData.status || 'Sent',
            deduplicationKey: dedupKey,
            referenceCode: options?.referenceCode,
            kind: options?.kind,
            timestamp: nowIso,
          };
          recordSmsLog(logEntry);
          if (dedupKey) smsDedupeStore.set(dedupKey, logEntry);
          return {
            sent: true,
            provider: 'Twilio',
            environment: 'production',
            messageId: twData.sid,
            deliveryStatus: twData.status || 'Sent',
            timestamp: nowIso,
          };
        }
        const errBody = await twRes.text();
        return { sent: false, provider: 'Twilio', deliveryStatus: 'Failed', detail: errBody };
      } catch (err) {
        return { sent: false, provider: 'Twilio', deliveryStatus: 'NetworkError', detail: (err as Error).message };
      }
    }

    return {
      sent: false,
      deliveryStatus: 'NotConfigured',
      detail: 'No SMS gateway credentials configured on server.',
    };
  } finally {
    if (dedupKey) {
      inFlightSmsKeys.delete(dedupKey);
    }
  }
}

function formatEatSmsDateTime(dateInput?: Date): string {
  const d = dateInput || new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  return `${get('day')}/${get('month')}/${get('year')} at ${get('hour')}:${get('minute')} ${(get('dayPeriod') || '').toUpperCase()}`.trim();
}

// 5b. Real-time Verified Transaction SMS Confirmation Dispatch (with verification & deduplication)
app.post('/api/sms/confirm', async (req: Request, res: Response) => {
  try {
    const {
      phoneNumber,
      message,
      referenceCode,
      amount,
      currency,
      details,
      type,
      checkoutRequestId,
      transactionKey,
      verified,
      senderId,
    } = req.body || {};

    const targetPhone = String(phoneNumber || DEFAULT_REGISTERED_PHONE).trim();
    if (!targetPhone) {
      return res.status(400).json({ sent: false, error: 'phoneNumber is required.' });
    }

    if (verified === false) {
      return res.status(400).json({
        success: false,
        sent: false,
        error: 'Transaction is not verified as completed. Confirmation SMS suppressed.',
      });
    }

    // If an STK CheckoutRequestID is attached for an M-Pesa deposit, verify Safaricom actually confirmed ResultCode === '0'
    if (type === 'deposit' && checkoutRequestId) {
      const cId = String(checkoutRequestId).trim();
      const cb = stkCallbackStore.get(cId);
      const log = stkTransactionLogs.find((l) => l.checkoutRequestId === cId);
      const alreadyVerified =
        (cb && cb.resultCode === '0') ||
        (log && log.latestStatus === 'completed' && log.latestResultCode === '0');

      if (!alreadyVerified) {
        return res.status(409).json({
          success: false,
          sent: false,
          verified: false,
          error: `M-Pesa STK transaction (${cId}) has not been verified as completed by Safaricom yet.`,
        });
      }
    }

    const formattedAmt = Number(amount || 0).toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const text =
      message ||
      `${referenceCode || 'TXN'} Confirmed. On ${formatEatSmsDateTime()}, ${currency || 'KES'} ${formattedAmt} ${details || 'processed on Kenyatta & Apex Vault'}.`;

    const dedupKey =
      (transactionKey && String(transactionKey).trim()) ||
      (checkoutRequestId ? `stk:${String(checkoutRequestId).trim()}` : undefined) ||
      (referenceCode ? `tx:${String(type || 'txn')}:${String(referenceCode).trim()}` : undefined);

    const outcome = await tryDispatchMobileSmsConfirmation(targetPhone, String(text), {
      deduplicationKey: dedupKey,
      kind: type ? String(type) : 'transaction',
      referenceCode: referenceCode ? String(referenceCode) : undefined,
      senderId: senderId ? String(senderId).trim() : undefined,
    });

    return res.json({
      success: outcome.sent,
      ...outcome,
      smsText: String(text),
      phone: `+${formatSafaricomPhone(targetPhone)}`,
    });
  } catch (err) {
    return res.status(500).json({ sent: false, error: (err as Error).message });
  }
});

// 5c. Live Test SMS Endpoint (for "TEST LIVE SMS" button — real Africa's Talking production dispatch)
app.post('/api/sms/test', async (req: Request, res: Response) => {
  try {
    const { phoneNumber, customMessage, senderId } = req.body || {};
    const targetPhone = String(phoneNumber || DEFAULT_REGISTERED_PHONE).trim();
    const formatted = formatSafaricomPhone(targetPhone);
    if (!isValidKenyanSafaricomPhone(formatted)) {
      return res.status(400).json({
        success: false,
        sent: false,
        error: `Invalid Kenyan mobile number "${targetPhone}". Expected e.g. +254797736534.`,
      });
    }

    const testRef = `LIVE-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const eatTime = formatEatSmsDateTime();
    const smsText =
      (customMessage && String(customMessage).trim()) ||
      `${testRef} Confirmed. Kenyatta & Apex Vault LIVE production SMS test to +${formatted} on ${eatTime}. Real-time transaction alerts for M-Pesa, Withdrawals, Bank & Internal transfers are active.`;

    const outcome = await tryDispatchMobileSmsConfirmation(`+${formatted}`, smsText, {
      kind: 'live_test',
      referenceCode: testRef,
      senderId: senderId ? String(senderId).trim() : undefined,
    });

    return res.status(200).json({
      success: outcome.sent,
      ...outcome,
      referenceCode: testRef,
      smsText,
      phone: `+${formatted}`,
    });
  } catch (err) {
    return res.status(500).json({ success: false, sent: false, error: (err as Error).message });
  }
});

// 5d. Africa's Talking Delivery Report (DLR) Callback & Logs
app.post('/api/sms/delivery-report', (req: Request, res: Response) => {
  const { id, status, phoneNumber, failureReason } = req.body || {};
  if (id) {
    const match = smsDeliveryLogs.find((l) => l.messageId === String(id));
    if (match) {
      match.dlrStatus = String(status || '');
      if (failureReason) match.dlrReason = String(failureReason);
    }
  }
  console.log(`Africa's Talking DLR: id=${id} phone=${phoneNumber} status=${status} reason=${failureReason || '-'}`);
  res.status(200).json({ received: true });
});

app.get('/api/sms/logs', (_req: Request, res: Response) => {
  const atUser = (process.env.AFRICASTALKING_USERNAME || '').trim();
  const atKey = (process.env.AFRICASTALKING_API_KEY || '').trim();
  const atEnv =
    (process.env.AFRICASTALKING_ENVIRONMENT || '').trim().toLowerCase() === 'sandbox' ||
    atUser.toLowerCase() === 'sandbox'
      ? 'sandbox'
      : 'production';
  res.json({
    logs: smsDeliveryLogs,
    smsConfigured: Boolean(atKey && atUser),
    smsProvider: atKey && atUser ? "Africa's Talking" : null,
    smsEnvironment: atKey && atUser ? atEnv : null,
    defaultRegisteredPhone: DEFAULT_REGISTERED_PHONE,
  });
});

app.post('/api/bank/transfer', async (req: Request, res: Response) => {
  try {
    const {
      sourceAccountName,
      bankName,
      bankPaybill,
      accountNumber,
      routingCode,
      accountHolder,
      amount,
      mobileTransactionCode,
      notifyPhone,
      executeLiveSettlement,
      notes,
      currency,
      customB2bShortcode,
      customInitiatorName,
      customSecurityCredential,
      customInitiatorPassword,
      customCertPem,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
    } = req.body || {};

    const cleanAccNum = String(accountNumber || '0610179711553').trim();
    if (!/^[a-zA-Z0-9-]{6,32}$/.test(cleanAccNum)) {
      return res.status(400).json({
        success: false,
        error: 'Please provide a valid bank account number (6 to 32 digits/characters).',
      });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 1) {
      return res.status(400).json({
        success: false,
        error: 'Transfer amount must be at least 1.',
      });
    }

    const cleanBankName = String(bankName || 'Equity Bank Kenya').trim() || 'Equity Bank Kenya';
    const cleanPaybill =
      String(bankPaybill || (cleanBankName.toLowerCase().includes('equity') ? '247247' : '247247')).trim();
    const cleanRouting = String(routingCode || 'EQBLKENA').trim() || 'EQBLKENA';
    const cleanHolder = String(accountHolder || 'Nancy Kenedy').trim() || 'Nancy Kenedy';
    const cleanSource = String(sourceAccountName || 'Kenyatta & Apex Vault').trim();
    const cleanCurrency = String(currency || 'KES').trim();
    const cleanPhone = notifyPhone ? formatSafaricomPhone(String(notifyPhone)) : '';

    const sanitizedMobileCode = mobileTransactionCode
      ? String(mobileTransactionCode)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
      : '';

    const timestampEat = getDarajaTimestamp();
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode =
      sanitizedMobileCode || `EQ${timestampEat.slice(4, 8)}${randomSuffix}`.slice(0, 12);

    let liveSettlementExecuted = false;
    let conversationId: string | undefined;
    let originatorConversationId: string | undefined;
    let settlementNotice = '';

    if (executeLiveSettlement === true) {
      const b2bShortCode = String(customB2bShortcode || MPESA_B2B_SHORTCODE).trim();
      const initiatorName = String(customInitiatorName || MPESA_B2B_INITIATOR_NAME).trim();
      const env = customEnv || MPESA_ENV;
      const baseUrl =
        env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';

      let securityCredential = String(
        customSecurityCredential || MPESA_B2B_SECURITY_CREDENTIAL
      ).trim();

      if (!securityCredential) {
        const rawPassword = String(
          customInitiatorPassword || MPESA_B2B_INITIATOR_PASSWORD
        ).trim();
        const rawCert = String(customCertPem || MPESA_B2B_CERT_PEM).trim();
        if (rawPassword && rawCert) {
          try {
            securityCredential = encryptSecurityCredential(rawPassword, rawCert);
          } catch (certErr) {
            return res.status(400).json({
              success: false,
              liveSettlementExecuted: false,
              error: `Failed to encrypt B2B Initiator Password with Certificate PEM: ${(certErr as Error).message}`,
            });
          }
        }
      }

      if (!initiatorName || !securityCredential) {
        return res.status(400).json({
          success: false,
          b2bConfigured: false,
          liveSettlementExecuted: false,
          error:
            `Live Safaricom B2B settlement to ${cleanBankName} (Paybill ${cleanPaybill}, Acc ${cleanAccNum}) requires Safaricom Daraja API Operator credentials (InitiatorName & SecurityCredential). Enter them in B2B Settings or switch to In-App Vault Ledger mode.`,
        });
      }

      const consumerKey = String(
        customConsumerKey || MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY
      ).trim();
      const consumerSecret = String(
        customConsumerSecret || MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET
      ).trim();

      const rawAppUrl =
        process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
          ? process.env.APP_URL
          : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
      const base = rawAppUrl.replace(/\/+$/, '');
      const resultUrl = `${base}/api/payments/daraja-b2b-result`;
      const timeoutUrl = `${base}/api/payments/daraja-b2b-timeout`;

      originatorConversationId = crypto.randomUUID();
      let token = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      const b2bPayload = {
        Initiator: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: 'BusinessPayBill',
        SenderIdentifierType: '4',
        RecieverIdentifierType: '4',
        Amount: Math.round(numericAmount),
        PartyA: b2bShortCode,
        PartyB: cleanPaybill,
        AccountReference: cleanAccNum,
        Requester: cleanPhone || undefined,
        Remarks: (notes ? String(notes) : `Apex to ${cleanBankName}`).slice(0, 100),
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
      };

      let b2bRes = await fetch(`${baseUrl}/mpesa/b2b/v1/paymentrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(b2bPayload),
      });

      if (b2bRes.status === 401) {
        token = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        b2bRes = await fetch(`${baseUrl}/mpesa/b2b/v1/paymentrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(b2bPayload),
        });
      }

      const b2bData = (await b2bRes.json()) as any;
      if (!b2bRes.ok || b2bData?.ResponseCode !== '0') {
        const errMsg =
          b2bData?.errorMessage ||
          b2bData?.ResponseDescription ||
          `Safaricom rejected B2B BusinessPayBill transfer (HTTP ${b2bRes.status})`;
        return res.status(400).json({
          success: false,
          b2bConfigured: true,
          liveSettlementExecuted: false,
          error: errMsg,
          darajaResponse: b2bData,
        });
      }

      liveSettlementExecuted = true;
      conversationId = b2bData?.ConversationID;
      originatorConversationId = b2bData?.OriginatorConversationID || originatorConversationId;
      settlementNotice = `Live Safaricom B2B transfer submitted to ${cleanBankName} (Paybill ${cleanPaybill}, Acc ${cleanAccNum}). Safaricom/Equity will send confirmation SMS once cleared.`;
    } else {
      settlementNotice = `Recorded on Kenyatta & Apex Vault ledger for ${cleanBankName} (Acc ${cleanAccNum}) with synchronized code ${referenceCode}. Note: External bank payout & mobile SMS require Safaricom Daraja B2B/B2C Operator or SMS gateway credentials.`;
    }

    let mobileSmsSent = false;
    let smsProvider: string | undefined;
    let smsEnvironment: 'sandbox' | 'production' | undefined;
    let smsMessageId: string | undefined;
    let smsDeliveryStatus: string | undefined;
    let smsCost: string | undefined;
    let smsDetail: string | undefined;
    const formattedAmt = numericAmount.toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const smsText = `${referenceCode} Confirmed. ${cleanCurrency} ${formattedAmt} sent to ${cleanBankName} A/C ${cleanAccNum} (${cleanHolder}) via Paybill ${cleanPaybill} on ${formatEatSmsDateTime()}. Transaction cost, ${cleanCurrency} 0.00. Ref synchronized with ${cleanSource}.`;

    const targetNotifyPhone = cleanPhone || formatSafaricomPhone(DEFAULT_REGISTERED_PHONE);
    if (targetNotifyPhone && isValidKenyanSafaricomPhone(targetNotifyPhone)) {
      const smsOutcome = await tryDispatchMobileSmsConfirmation(targetNotifyPhone, smsText, {
        deduplicationKey: `tx:bank:${referenceCode}`,
        kind: 'bank_transfer',
        referenceCode,
      });
      mobileSmsSent = smsOutcome.sent;
      smsProvider = smsOutcome.provider;
      smsEnvironment = smsOutcome.environment;
      smsMessageId = smsOutcome.messageId;
      smsDeliveryStatus = smsOutcome.deliveryStatus;
      smsCost = smsOutcome.cost;
      smsDetail = smsOutcome.detail;

      if (smsOutcome.sent) {
        if (smsOutcome.environment === 'sandbox') {
          settlementNotice += ` Confirmation SMS accepted by Africa's Talking Sandbox for +${targetNotifyPhone}${smsOutcome.messageId ? ` (ID: ${smsOutcome.messageId})` : ''}.`;
        } else {
          settlementNotice += ` Mobile confirmation SMS delivered to +${targetNotifyPhone} via ${smsOutcome.provider}${smsOutcome.messageId ? ` (ID: ${smsOutcome.messageId})` : ''}.`;
        }
      } else if (smsOutcome.detail) {
        settlementNotice += ` SMS notice: ${smsOutcome.detail}`;
      }
    }

    const record: BankTransferRecord = {
      id: `BTX-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      referenceCode,
      mobileTransactionCode: sanitizedMobileCode || referenceCode,
      sourceAccountName: cleanSource,
      bankName: cleanBankName,
      bankPaybill: cleanPaybill,
      accountNumber: cleanAccNum,
      routingCode: cleanRouting,
      accountHolder: cleanHolder,
      amount: +numericAmount.toFixed(2),
      fee: 0,
      netAmount: +numericAmount.toFixed(2),
      currency: cleanCurrency,
      notifyPhone: cleanPhone || undefined,
      settlementMode: liveSettlementExecuted ? 'daraja_b2b' : 'ledger_only',
      liveSettlementExecuted,
      mobileSmsSent,
      settlementNotice,
      conversationId,
      originatorConversationId,
      notes: notes ? String(notes).trim() : undefined,
      status: 'completed',
      timestamp: new Date().toISOString(),
    };

    bankTransferLogs.unshift(record);
    if (bankTransferLogs.length > 50) {
      bankTransferLogs.pop();
    }

    console.log(
      `Bank Transfer [${record.settlementMode}]: ${cleanCurrency} ${record.amount} -> ${cleanBankName} (${cleanAccNum}) | Ref=${referenceCode} | LiveB2B=${liveSettlementExecuted} | SmsSent=${mobileSmsSent} (${smsEnvironment || 'none'})`
    );

    return res.json({
      success: true,
      ...record,
      smsText,
      smsProvider,
      smsEnvironment,
      smsMessageId,
      smsDeliveryStatus,
      smsCost,
      smsDetail,
      message: settlementNotice,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: (err as Error).message || 'Failed to process bank transfer.',
    });
  }
});

function handleB2bResultCallback(req: Request, res: Response) {
  try {
    const result = req.body?.Result;
    if (result) {
      const conversationId = String(result.ConversationID || '');
      const originatorId = String(result.OriginatorConversationID || '');
      const resultCode = String(result.ResultCode ?? '');
      const resultDesc = String(result.ResultDesc || '');
      const transactionId = result.TransactionID ? String(result.TransactionID) : undefined;
      if (conversationId) {
        b2bCallbackStore.set(conversationId, {
          conversationId,
          originatorConversationId: originatorId,
          resultCode,
          resultDesc,
          transactionId,
          receivedAt: new Date().toISOString(),
        });
      }
      const log = bankTransferLogs.find(
        (l) =>
          (conversationId && l.conversationId === conversationId) ||
          (originatorId && l.originatorConversationId === originatorId)
      );
      if (log) {
        log.status = resultCode === '0' ? 'completed' : 'failed';
        if (transactionId) {
          log.referenceCode = transactionId;
          log.mobileTransactionCode = transactionId;
        }
        log.settlementNotice = `Safaricom B2B Result (${resultCode}): ${resultDesc}`;
      }
      const tillLog = tillTransferLogs.find(
        (l) =>
          (conversationId && l.conversationId === conversationId) ||
          (originatorId && l.originatorConversationId === originatorId)
      );
      if (tillLog) {
        tillLog.status = resultCode === '0' ? 'completed' : 'failed';
        if (transactionId) {
          tillLog.referenceCode = transactionId;
          tillLog.mobileTransactionCode = transactionId;
        }
        tillLog.settlementNotice = `Safaricom B2B BuyGoods Result (${resultCode}): ${resultDesc}`;
      }
    }
  } catch (err) {
    console.warn('B2B callback parse notice:', (err as Error).message);
  }
  res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}

app.post('/api/payments/daraja-b2b-result', handleB2bResultCallback);
app.post('/api/payments/daraja-b2b-timeout', handleB2bResultCallback);

// 7. Kenyatta & Apex Vault -> M-Pesa Buy Goods Till (Default Till 1878889 / Store 1411049)
interface TillTransferRecord {
  id: string;
  operationType: 'transfer' | 'withdrawal';
  referenceCode: string;
  mobileTransactionCode?: string;
  sourceAccountName: string;
  tillNumber: string;
  storeNumber: string;
  tillName: string;
  amount: number;
  fee: number;
  netAmount: number;
  currency: string;
  notifyPhone?: string;
  darajaOAuthVerified: boolean;
  settlementMode: 'daraja_b2b' | 'ledger_only';
  liveSettlementExecuted: boolean;
  mobileSmsSent: boolean;
  settlementNotice: string;
  conversationId?: string;
  originatorConversationId?: string;
  notes?: string;
  status: 'completed' | 'failed';
  timestamp: string;
}

const tillTransferLogs: TillTransferRecord[] = [];

app.post('/api/till/transfer', async (req: Request, res: Response) => {
  try {
    const {
      sourceAccountName,
      operationType,
      tillNumber,
      storeNumber,
      tillName,
      amount,
      currency,
      mobileTransactionCode,
      notifyPhone,
      executeLiveSettlement,
      notes,
      customB2bShortcode,
      customInitiatorName,
      customSecurityCredential,
      customInitiatorPassword,
      customCertPem,
      customConsumerKey,
      customConsumerSecret,
      customEnv,
    } = req.body || {};

    const cleanTill = String(tillNumber || MPESA_PARTY_B || '1878889')
      .replace(/\D/g, '')
      .trim();
    if (!/^\d{5,10}$/.test(cleanTill)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid Safaricom M-Pesa Till Number (5 to 10 digits, e.g. 1878889).',
      });
    }

    const cleanStore = String(storeNumber || MPESA_SHORTCODE || '1411049')
      .replace(/\D/g, '')
      .trim();
    if (!/^\d{5,10}$/.test(cleanStore)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid Safaricom M-Pesa Store Number (5 to 10 digits, e.g. 1411049).',
      });
    }

    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount < 1) {
      return res.status(400).json({
        success: false,
        error: 'Transfer/withdrawal amount must be at least 1.',
      });
    }

    const opType: 'transfer' | 'withdrawal' =
      operationType === 'withdrawal' ? 'withdrawal' : 'transfer';
    const cleanTillName =
      String(tillName || 'M-Pesa Buy Goods Till').trim() || 'M-Pesa Buy Goods Till';
    const cleanSource = String(sourceAccountName || 'Kenyatta & Apex Vault').trim();
    const cleanCurrency = String(currency || 'KES').trim();
    const cleanPhone = notifyPhone ? formatSafaricomPhone(String(notifyPhone)) : '';

    const sanitizedMobileCode = mobileTransactionCode
      ? String(mobileTransactionCode)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
      : '';

    const timestampEat = getDarajaTimestamp();
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode =
      sanitizedMobileCode || `TL${timestampEat.slice(4, 8)}${randomSuffix}`.slice(0, 12);

    const env = customEnv || MPESA_ENV;
    const baseUrl =
      env === 'sandbox' ? 'https://sandbox.safaricom.co.ke' : 'https://api.safaricom.co.ke';
    const consumerKey = String(
      customConsumerKey || MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY
    ).trim();
    const consumerSecret = String(
      customConsumerSecret || MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET
    ).trim();

    // Verify available Daraja credentials (Store 1411049 / Till 1878889) via live OAuth token
    let darajaOAuthVerified = false;
    let darajaToken = '';
    try {
      darajaToken = await getMpesaToken(consumerKey, consumerSecret, baseUrl);
      darajaOAuthVerified = Boolean(darajaToken);
    } catch (oauthErr) {
      console.warn('Daraja Till OAuth verification notice:', (oauthErr as Error).message);
    }

    let liveSettlementExecuted = false;
    let conversationId: string | undefined;
    let originatorConversationId: string | undefined;
    let settlementNotice = '';

    if (executeLiveSettlement === true) {
      const b2bShortCode = String(
        customB2bShortcode || MPESA_B2B_SHORTCODE || cleanStore
      ).trim();
      const initiatorName = String(customInitiatorName || MPESA_B2B_INITIATOR_NAME).trim();

      let securityCredential = String(
        customSecurityCredential || MPESA_B2B_SECURITY_CREDENTIAL
      ).trim();

      if (!securityCredential) {
        const rawPassword = String(
          customInitiatorPassword || MPESA_B2B_INITIATOR_PASSWORD
        ).trim();
        const rawCert = String(customCertPem || MPESA_B2B_CERT_PEM).trim();
        if (rawPassword && rawCert) {
          try {
            securityCredential = encryptSecurityCredential(rawPassword, rawCert);
          } catch (certErr) {
            return res.status(400).json({
              success: false,
              liveSettlementExecuted: false,
              error: `Failed to encrypt B2B Initiator Password with Certificate PEM: ${(certErr as Error).message}`,
            });
          }
        }
      }

      if (!initiatorName || !securityCredential) {
        return res.status(400).json({
          success: false,
          b2bConfigured: false,
          liveSettlementExecuted: false,
          error: `Live Safaricom B2B BusinessBuyGoods payout to Till ${cleanTill} (Store ${cleanStore}) requires Safaricom Daraja B2B API Operator credentials (InitiatorName & SecurityCredential). Enter them in B2B Settings or leave live B2B unchecked to execute using your available Vault, Daraja OAuth, and SMS credentials.`,
        });
      }

      const rawAppUrl =
        process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
          ? process.env.APP_URL
          : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
      const base = rawAppUrl.replace(/\/+$/, '');
      const resultUrl = `${base}/api/payments/daraja-b2b-result`;
      const timeoutUrl = `${base}/api/payments/daraja-b2b-timeout`;

      originatorConversationId = crypto.randomUUID();
      const token =
        darajaToken || (await getMpesaToken(consumerKey, consumerSecret, baseUrl));
      const b2bPayload = {
        Initiator: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: 'BusinessBuyGoods',
        SenderIdentifierType: '4',
        RecieverIdentifierType: '2',
        Amount: Math.round(numericAmount),
        PartyA: b2bShortCode,
        PartyB: cleanTill,
        Requester: cleanPhone || undefined,
        Remarks: (notes ? String(notes) : `Apex to Till ${cleanTill} (Store ${cleanStore})`).slice(
          0,
          100
        ),
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
      };

      let b2bRes = await fetch(`${baseUrl}/mpesa/b2b/v1/paymentrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(b2bPayload),
      });

      if (b2bRes.status === 401) {
        const refreshed = await getMpesaToken(consumerKey, consumerSecret, baseUrl, true);
        b2bRes = await fetch(`${baseUrl}/mpesa/b2b/v1/paymentrequest`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${refreshed}`,
            'Content-Type': 'application/json',
          },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(b2bPayload),
        });
      }

      const b2bData = (await b2bRes.json()) as any;
      if (!b2bRes.ok || b2bData?.ResponseCode !== '0') {
        const errMsg =
          b2bData?.errorMessage ||
          b2bData?.ResponseDescription ||
          `Safaricom rejected B2B BusinessBuyGoods transfer to Till ${cleanTill} (HTTP ${b2bRes.status})`;
        return res.status(400).json({
          success: false,
          b2bConfigured: true,
          liveSettlementExecuted: false,
          error: errMsg,
          darajaResponse: b2bData,
        });
      }

      liveSettlementExecuted = true;
      conversationId = b2bData?.ConversationID;
      originatorConversationId = b2bData?.OriginatorConversationID || originatorConversationId;
      settlementNotice = `Live Safaricom B2B BusinessBuyGoods ${opType} submitted to Till ${cleanTill} (Store ${cleanStore}). Safaricom confirmation will arrive once cleared.`;
    } else {
      settlementNotice = `Processed ${opType} to M-Pesa Till ${cleanTill} (Store ${cleanStore}) with synced code ${referenceCode}${
        darajaOAuthVerified
          ? ` · Safaricom Daraja credentials for Store ${cleanStore} verified live (${env}).`
          : '.'
      }`;
    }

    let mobileSmsSent = false;
    let smsProvider: string | undefined;
    let smsEnvironment: 'sandbox' | 'production' | undefined;
    let smsMessageId: string | undefined;
    let smsDeliveryStatus: string | undefined;
    let smsCost: string | undefined;
    let smsDetail: string | undefined;
    const formattedAmt = numericAmount.toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const actionLabel = opType === 'withdrawal' ? 'withdrawn to' : 'paid to';
    const smsText = `${referenceCode} Confirmed. ${cleanCurrency} ${formattedAmt} ${actionLabel} ${cleanTillName} Till ${cleanTill} (Store ${cleanStore}) on ${formatEatSmsDateTime()} from ${cleanSource}. Transaction cost, ${cleanCurrency} 0.00.`;

    const targetNotifyPhone = cleanPhone || formatSafaricomPhone(DEFAULT_REGISTERED_PHONE);
    if (targetNotifyPhone && isValidKenyanSafaricomPhone(targetNotifyPhone)) {
      const smsOutcome = await tryDispatchMobileSmsConfirmation(targetNotifyPhone, smsText, {
        deduplicationKey: `tx:till:${referenceCode}`,
        kind: `till_${opType}`,
        referenceCode,
      });
      mobileSmsSent = smsOutcome.sent;
      smsProvider = smsOutcome.provider;
      smsEnvironment = smsOutcome.environment;
      smsMessageId = smsOutcome.messageId;
      smsDeliveryStatus = smsOutcome.deliveryStatus;
      smsCost = smsOutcome.cost;
      smsDetail = smsOutcome.detail;

      if (smsOutcome.sent) {
        if (smsOutcome.environment === 'sandbox') {
          settlementNotice += ` Confirmation SMS accepted by Africa's Talking Sandbox for +${targetNotifyPhone}${smsOutcome.messageId ? ` (ID: ${smsOutcome.messageId})` : ''}.`;
        } else {
          settlementNotice += ` Mobile confirmation SMS delivered to +${targetNotifyPhone} via ${smsOutcome.provider}${smsOutcome.messageId ? ` (ID: ${smsOutcome.messageId})` : ''}.`;
        }
      } else if (smsOutcome.detail) {
        settlementNotice += ` SMS notice: ${smsOutcome.detail}`;
      }
    }

    const record: TillTransferRecord = {
      id: `TTX-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      operationType: opType,
      referenceCode,
      mobileTransactionCode: sanitizedMobileCode || referenceCode,
      sourceAccountName: cleanSource,
      tillNumber: cleanTill,
      storeNumber: cleanStore,
      tillName: cleanTillName,
      amount: +numericAmount.toFixed(2),
      fee: 0,
      netAmount: +numericAmount.toFixed(2),
      currency: cleanCurrency,
      notifyPhone: targetNotifyPhone || undefined,
      darajaOAuthVerified,
      settlementMode: liveSettlementExecuted ? 'daraja_b2b' : 'ledger_only',
      liveSettlementExecuted,
      mobileSmsSent,
      settlementNotice,
      conversationId,
      originatorConversationId,
      notes: notes ? String(notes).trim() : undefined,
      status: 'completed',
      timestamp: new Date().toISOString(),
    };

    tillTransferLogs.unshift(record);
    if (tillTransferLogs.length > 50) {
      tillTransferLogs.pop();
    }

    console.log(
      `Till ${opType} [${record.settlementMode}]: ${cleanCurrency} ${record.amount} -> Till ${cleanTill} (Store ${cleanStore}) | Ref=${referenceCode} | DarajaOAuth=${darajaOAuthVerified} | SmsSent=${mobileSmsSent}`
    );

    return res.json({
      success: true,
      ...record,
      smsText,
      smsProvider,
      smsEnvironment,
      smsMessageId,
      smsDeliveryStatus,
      smsCost,
      smsDetail,
      message: settlementNotice,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: (err as Error).message || 'Failed to process M-Pesa Till transfer.',
    });
  }
});

app.get('/api/till/transfers', (_req: Request, res: Response) => {
  res.json({
    transfers: tillTransferLogs,
    defaultTill: {
      tillNumber: MPESA_PARTY_B,
      storeNumber: MPESA_SHORTCODE,
      tillName: 'Kenyatta & Apex Merchant Till',
    },
  });
});

app.get('/api/bank/transfers', (_req: Request, res: Response) => {
  res.json({
    transfers: bankTransferLogs,
    defaultBank: {
      bankName: 'Equity Bank Kenya',
      bankPaybill: '247247',
      accountNumber: '0610179711553',
      routingCode: 'EQBLKENA',
    },
  });
});

// 8. Safaricom USSD Gateway Integration (Production Daraja STK, B2C, B2B, PIN & SSE)
const ussdService = new UssdGatewayService({
  formatSafaricomPhone,
  isValidKenyanSafaricomPhone,
  formatEatSmsDateTime,
  resolvePublicBaseUrl: () => {
    const rawAppUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
    const base = rawAppUrl.replace(/\/+$/, '');
    return { baseUrl: base, authGated: base.includes('ais-dev-') };
  },
  getDarajaStatus: () => {
    const hasB2cSecurity = Boolean(
      MPESA_B2C_SECURITY_CREDENTIAL || (MPESA_B2C_INITIATOR_PASSWORD && MPESA_B2C_CERT_PEM)
    );
    const hasB2bSecurity = Boolean(
      MPESA_B2B_SECURITY_CREDENTIAL || (MPESA_B2B_INITIATOR_PASSWORD && MPESA_B2B_CERT_PEM)
    );
    return {
      environment: MPESA_ENV,
      shortCode: MPESA_SHORTCODE,
      partyB: MPESA_PARTY_B,
      hasConsumerKey: Boolean(MPESA_CONSUMER_KEY),
      hasConsumerSecret: Boolean(MPESA_CONSUMER_SECRET),
      hasPasskey: Boolean(MPESA_PASSKEY),
      b2cConfigured: Boolean(MPESA_B2C_INITIATOR_NAME && hasB2cSecurity),
      b2bConfigured: Boolean(MPESA_B2B_INITIATOR_NAME && hasB2bSecurity),
      smsConfigured: Boolean(process.env.AFRICASTALKING_API_KEY && process.env.AFRICASTALKING_USERNAME),
      defaultRegisteredPhone: DEFAULT_REGISTERED_PHONE,
    };
  },
  initiateDarajaStkPush: async ({ phoneNumber, amount, accountReference, transactionDesc }) => {
    const formattedPhone = formatSafaricomPhone(phoneNumber);
    const numericAmount = Math.round(Number(amount));
    const resolvedTxType =
      MPESA_TRANSACTION_TYPE === 'CustomerBuyGoodsOnline'
        ? 'CustomerBuyGoodsOnline'
        : 'CustomerPayBillOnline';
    const timestamp = getDarajaTimestamp();
    const password = Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString('base64');
    const { callbackUrl, callbackAuthGated } = resolveCallbackUrl();
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode = `MP-${timestamp.slice(2, 8)}${randomSuffix}`;

    let darajaSuccess = false;
    let darajaData: any = null;
    let darajaNotice = '';

    try {
      let token = await getMpesaToken(MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, DARAJA_BASE_URL);
      const stkPayload = {
        BusinessShortCode: MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: resolvedTxType,
        Amount: numericAmount,
        PartyA: formattedPhone,
        PartyB: MPESA_PARTY_B,
        PhoneNumber: formattedPhone,
        CallBackURL: callbackUrl,
        AccountReference: accountReference.slice(0, 12) || 'ApexVault',
        TransactionDesc: transactionDesc.slice(0, 13) || 'USSD Deposit',
      };
      let stkRes = await fetch(`${DARAJA_BASE_URL}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(stkPayload),
      });
      if (stkRes.status === 401) {
        token = await getMpesaToken(MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, DARAJA_BASE_URL, true);
        stkRes = await fetch(`${DARAJA_BASE_URL}/mpesa/stkpush/v1/processrequest`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(stkPayload),
        });
      }
      darajaData = await stkRes.json();
      if (stkRes.ok && darajaData?.ResponseCode === '0') {
        darajaSuccess = true;
        darajaNotice =
          darajaData.CustomerMessage ||
          `STK Push sent to +${formattedPhone}. Enter your M-Pesa PIN on your handset.`;
      } else {
        darajaNotice =
          darajaData?.errorMessage ||
          darajaData?.ResponseDescription ||
          `Safaricom rejected STK request (HTTP ${stkRes.status})`;
      }
    } catch (err) {
      darajaNotice = (err as Error).message || 'Could not reach Safaricom Daraja API.';
    }

    const checkoutRequestId = darajaData?.CheckoutRequestID;
    if (checkoutRequestId) {
      recordStkLog({
        id: referenceCode,
        timestampEat: timestamp,
        createdAt: new Date().toISOString(),
        phone: formattedPhone,
        amount: numericAmount,
        shortCode: MPESA_SHORTCODE,
        partyB: MPESA_PARTY_B,
        transactionType: resolvedTxType,
        environment: MPESA_ENV,
        callbackUrl,
        callbackAuthGated,
        darajaAccepted: darajaSuccess,
        responseCode: darajaData?.ResponseCode,
        responseDescription: darajaData?.ResponseDescription,
        merchantRequestId: darajaData?.MerchantRequestID,
        checkoutRequestId,
        errorMessage: darajaSuccess ? undefined : darajaNotice,
        latestStatus: darajaSuccess ? 'pending' : 'failed',
        latestResultDesc: darajaNotice,
      });
    }

    return {
      success: darajaSuccess,
      referenceCode,
      checkoutRequestId,
      shortCode: MPESA_SHORTCODE,
      partyB: MPESA_PARTY_B,
      customerMessage: darajaNotice,
      error: darajaSuccess ? undefined : darajaNotice,
    };
  },
  queryDarajaStkStatus: async (checkoutRequestId) => {
    const cb = stkCallbackStore.get(checkoutRequestId);
    if (cb) {
      return {
        status: cb.resultCode === '0' ? 'completed' : 'failed',
        resultCode: cb.resultCode,
        resultDesc: cb.resultDesc,
        mpesaReceiptNumber: cb.mpesaReceiptNumber,
      };
    }
    const timestamp = getDarajaTimestamp();
    const password = Buffer.from(`${MPESA_SHORTCODE}${MPESA_PASSKEY}${timestamp}`).toString('base64');
    const token = await getMpesaToken(MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET, DARAJA_BASE_URL);
    const qRes = await fetch(`${DARAJA_BASE_URL}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        BusinessShortCode: MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    });
    const qData = (await qRes.json()) as any;
    if (qData && qData.ResultCode !== undefined && qData.ResultCode !== null) {
      const codeStr = String(qData.ResultCode);
      const log = stkTransactionLogs.find((l) => l.checkoutRequestId === checkoutRequestId);
      if (log) {
        log.latestStatus = codeStr === '0' ? 'completed' : 'failed';
        log.latestResultCode = codeStr;
        log.latestResultDesc = qData.ResultDesc;
      }
      return {
        status: codeStr === '0' ? 'completed' : 'failed',
        resultCode: codeStr,
        resultDesc: qData.ResultDesc,
      };
    }
    if (/does not exist/i.test(String(qData?.errorMessage || ''))) {
      return {
        status: 'failed',
        resultCode: String(qData?.errorCode || '404'),
        resultDesc: String(qData?.errorMessage),
      };
    }
    return { status: 'pending' };
  },
  initiateDarajaB2cWithdrawal: async ({ phoneNumber, amount, remarks, occasion }) => {
    const initiatorName = MPESA_B2C_INITIATOR_NAME.trim();
    let securityCredential = MPESA_B2C_SECURITY_CREDENTIAL.trim();
    if (!securityCredential && MPESA_B2C_INITIATOR_PASSWORD && MPESA_B2C_CERT_PEM) {
      try {
        securityCredential = encryptSecurityCredential(
          MPESA_B2C_INITIATOR_PASSWORD.trim(),
          MPESA_B2C_CERT_PEM.trim()
        );
      } catch (err) {
        return {
          success: false,
          b2cConfigured: false,
          error: `B2C credential encryption error: ${(err as Error).message}`,
        };
      }
    }
    if (!initiatorName || !securityCredential) {
      return {
        success: false,
        b2cConfigured: false,
        error:
          'Safaricom Daraja B2C payout credentials (MPESA_B2C_INITIATOR_NAME & MPESA_B2C_SECURITY_CREDENTIAL) are not configured on the server.',
      };
    }

    const formattedPhone = formatSafaricomPhone(phoneNumber);
    const numericAmount = Math.round(Number(amount));
    const timestamp = getDarajaTimestamp();
    const referenceCode = `MP-B2C${timestamp.slice(4, 8)}${Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase()}`;
    const originatorConversationId = crypto.randomUUID();
    const { resultUrl, timeoutUrl } = resolveB2cCallbackUrls();
    const consumerKey = (MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY).trim();
    const consumerSecret = (MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET).trim();

    try {
      const token = await getMpesaToken(consumerKey, consumerSecret, DARAJA_BASE_URL);
      const b2cPayload = {
        OriginatorConversationID: originatorConversationId,
        InitiatorName: initiatorName,
        SecurityCredential: securityCredential,
        CommandID: MPESA_B2C_COMMAND_ID || 'BusinessPayment',
        Amount: numericAmount,
        PartyA: MPESA_B2C_SHORTCODE,
        PartyB: formattedPhone,
        Remarks: remarks.slice(0, 100),
        QueueTimeOutURL: timeoutUrl,
        ResultURL: resultUrl,
        Occasion: occasion.slice(0, 100),
      };
      let b2cRes = await fetch(`${DARAJA_BASE_URL}/mpesa/b2c/v3/paymentrequest`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(b2cPayload),
      });
      if (b2cRes.status === 404) {
        const { OriginatorConversationID: _omit, ...v1Payload } = b2cPayload;
        b2cRes = await fetch(`${DARAJA_BASE_URL}/mpesa/b2c/v1/paymentrequest`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(v1Payload),
        });
      }
      const b2cData = (await b2cRes.json()) as any;
      const ok = b2cRes.ok && b2cData?.ResponseCode === '0';
      const errMsg =
        b2cData?.errorMessage ||
        b2cData?.ResponseDescription ||
        `Safaricom rejected B2C payout (HTTP ${b2cRes.status})`;
      const conversationId = b2cData?.ConversationID || '';
      const returnedOriginatorId = b2cData?.OriginatorConversationID || originatorConversationId;

      recordB2cLog({
        id: referenceCode,
        timestampEat: timestamp,
        createdAt: new Date().toISOString(),
        phone: formattedPhone,
        amount: numericAmount,
        b2cShortCode: MPESA_B2C_SHORTCODE,
        commandId: MPESA_B2C_COMMAND_ID || 'BusinessPayment',
        initiatorName,
        environment: MPESA_ENV,
        resultUrl,
        darajaAccepted: ok,
        conversationId,
        originatorConversationId: returnedOriginatorId,
        errorMessage: ok ? undefined : errMsg,
        latestStatus: ok ? 'pending' : 'failed',
        latestResultDesc: ok ? b2cData.ResponseDescription : errMsg,
      });

      return {
        success: ok,
        b2cConfigured: true,
        referenceCode,
        conversationId,
        originatorConversationId: returnedOriginatorId,
        shortCode: MPESA_B2C_SHORTCODE,
        message: ok ? `KES ${numericAmount} B2C payout submitted for +${formattedPhone}.` : undefined,
        error: ok ? undefined : errMsg,
      };
    } catch (err) {
      return {
        success: false,
        b2cConfigured: true,
        error: (err as Error).message || 'Failed to reach Safaricom Daraja B2C API.',
      };
    }
  },
  initiateDarajaB2bTransfer: async ({
    targetType,
    amount,
    accountReference,
    partyB,
    phoneNumber,
    remarks,
  }) => {
    const initiatorName = MPESA_B2B_INITIATOR_NAME.trim();
    let securityCredential = MPESA_B2B_SECURITY_CREDENTIAL.trim();
    if (!securityCredential && MPESA_B2B_INITIATOR_PASSWORD && MPESA_B2B_CERT_PEM) {
      try {
        securityCredential = encryptSecurityCredential(
          MPESA_B2B_INITIATOR_PASSWORD.trim(),
          MPESA_B2B_CERT_PEM.trim()
        );
      } catch (err) {
        return {
          success: false,
          b2bConfigured: false,
          error: (err as Error).message,
        };
      }
    }
    if (!initiatorName || !securityCredential) {
      return {
        success: false,
        b2bConfigured: false,
        error: 'Safaricom Daraja B2B credentials are not configured on the server.',
      };
    }

    const rawAppUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : 'https://ais-pre-bs5t4lwxmegnqtbd7nbrpt-834191487880.europe-west2.run.app';
    const base = rawAppUrl.replace(/\/+$/, '');
    const token = await getMpesaToken(
      (MPESA_B2C_CONSUMER_KEY || MPESA_CONSUMER_KEY).trim(),
      (MPESA_B2C_CONSUMER_SECRET || MPESA_CONSUMER_SECRET).trim(),
      DARAJA_BASE_URL
    );
    const payload = {
      Initiator: initiatorName,
      SecurityCredential: securityCredential,
      CommandID: targetType === 'till' ? 'BusinessBuyGoods' : 'BusinessPayBill',
      SenderIdentifierType: '4',
      RecieverIdentifierType: targetType === 'till' ? '2' : '4',
      Amount: Math.round(amount),
      PartyA: MPESA_B2B_SHORTCODE,
      PartyB: partyB,
      AccountReference: targetType === 'bank' ? accountReference : undefined,
      Requester: formatSafaricomPhone(phoneNumber),
      Remarks: remarks.slice(0, 100),
      QueueTimeOutURL: `${base}/api/payments/daraja-b2b-timeout`,
      ResultURL: `${base}/api/payments/daraja-b2b-result`,
    };
    const res = await fetch(`${DARAJA_BASE_URL}/mpesa/b2b/v1/paymentrequest`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as any;
    const ok = res.ok && data?.ResponseCode === '0';
    const referenceCode = `${targetType === 'till' ? 'TL' : 'EQ'}${getDarajaTimestamp().slice(
      4,
      8
    )}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    return {
      success: ok,
      b2bConfigured: true,
      referenceCode,
      conversationId: data?.ConversationID,
      originatorConversationId: data?.OriginatorConversationID,
      message: ok ? `Daraja B2B submitted (${referenceCode}).` : undefined,
      error: ok ? undefined : data?.errorMessage || data?.ResponseDescription || `HTTP ${res.status}`,
    };
  },
  dispatchVerifiedSms: async (phone, message, options) => {
    const out = await tryDispatchMobileSmsConfirmation(phone, message, options);
    return {
      sent: out.sent,
      messageId: out.messageId,
      deliveryStatus: out.deliveryStatus,
    };
  },
});

app.post('/api/ussd/callback', (req: Request, res: Response) => {
  void ussdService.handleCallbackRequest(req, res);
});

app.post('/api/ussd/dial', (req: Request, res: Response) => {
  void ussdService.handleCallbackRequest(req, res, { isOperatorConsole: true });
});

app.get('/api/ussd/status', (_req: Request, res: Response) => {
  res.json(ussdService.getProvisioningStatus());
});

app.get('/api/ussd/events', (req: Request, res: Response) => {
  ussdService.addSseClient(res);
});

app.get('/api/ussd/vault', (_req: Request, res: Response) => {
  res.json(ussdService.getVaultState());
});

app.post('/api/ussd/sync-vault', (req: Request, res: Response) => {
  res.json(ussdService.syncVaultFromClient(req.body || {}));
});

// Persistent Browser <-> Server Vault Balance Synchronization Endpoints
app.get('/api/vault', (_req: Request, res: Response) => {
  res.json(ussdService.getVaultState());
});

app.post('/api/vault/sync', (req: Request, res: Response) => {
  res.json(ussdService.syncVaultFromClient(req.body || {}));
});

// 9. PayPal Payouts API v1 Integration (Live & Sandbox — Real PayPal OAuth2 + Payouts)
interface PayPalPayoutRecord {
  id: string;
  referenceCode: string;
  payoutBatchId: string;
  payoutItemId?: string;
  paypalTransactionId?: string;
  senderBatchId: string;
  recipientEmail: string;
  sourceAccountName: string;
  amountKes: number;
  payoutAmount: number;
  payoutCurrency: 'USD' | 'EUR' | 'GBP';
  fxRate: number;
  paypalFee?: string;
  environment: 'live' | 'sandbox';
  batchStatus: string;
  itemStatus: string;
  errorMessage?: string;
  mobileSmsSent: boolean;
  smsText?: string;
  smsProvider?: string;
  smsEnvironment?: 'sandbox' | 'production';
  smsMessageId?: string;
  smsDeliveryStatus?: string;
  smsCost?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

const PAYPAL_PAYOUTS_FILE = path.resolve(process.cwd(), '.data', 'paypal-payouts.json');
const paypalPayoutLogs: PayPalPayoutRecord[] = [];
const paypalTokenCache = new Map<string, { token: string; expiresAt: number }>();
let fxCache: {
  kesPerUsd: number;
  kesPerEur: number;
  kesPerGbp: number;
  source: string;
  updatedAt: string;
  fetchedAtMs: number;
} | null = null;

function loadPersistedPayPalPayouts() {
  try {
    if (!fs.existsSync(PAYPAL_PAYOUTS_FILE)) return;
    const raw = fs.readFileSync(PAYPAL_PAYOUTS_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as PayPalPayoutRecord[];
    if (Array.isArray(parsed)) {
      paypalPayoutLogs.splice(0, paypalPayoutLogs.length, ...parsed.slice(0, 40));
    }
  } catch (err) {
    console.warn('Could not load PayPal payouts history:', (err as Error).message);
  }
}

function persistPayPalPayouts() {
  try {
    const dir = path.dirname(PAYPAL_PAYOUTS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${PAYPAL_PAYOUTS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(paypalPayoutLogs.slice(0, 40), null, 2), 'utf8');
    fs.renameSync(tmp, PAYPAL_PAYOUTS_FILE);
  } catch (err) {
    console.warn('Could not persist PayPal payouts:', (err as Error).message);
  }
}

loadPersistedPayPalPayouts();

function recordPayPalPayout(entry: PayPalPayoutRecord) {
  const idx = paypalPayoutLogs.findIndex((p) => p.payoutBatchId === entry.payoutBatchId);
  if (idx >= 0) {
    paypalPayoutLogs[idx] = entry;
  } else {
    paypalPayoutLogs.unshift(entry);
    if (paypalPayoutLogs.length > 40) {
      paypalPayoutLogs.pop();
    }
  }
  persistPayPalPayouts();
}

function getPayPalBaseUrl(env: 'live' | 'sandbox'): string {
  return env === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

async function getPayPalFxRates(): Promise<{
  kesPerUsd: number;
  kesPerEur: number;
  kesPerGbp: number;
  source: string;
  updatedAt: string;
}> {
  const envOverride = Number(process.env.PAYPAL_FX_KES_PER_USD || '');
  if (Number.isFinite(envOverride) && envOverride > 10) {
    return {
      kesPerUsd: +envOverride.toFixed(2),
      kesPerEur: +(envOverride * 1.08).toFixed(2),
      kesPerGbp: +(envOverride * 1.27).toFixed(2),
      source: 'env_override',
      updatedAt: new Date().toISOString(),
    };
  }

  if (fxCache && Date.now() - fxCache.fetchedAtMs < 60 * 60 * 1000) {
    return {
      kesPerUsd: fxCache.kesPerUsd,
      kesPerEur: fxCache.kesPerEur,
      kesPerGbp: fxCache.kesPerGbp,
      source: fxCache.source,
      updatedAt: fxCache.updatedAt,
    };
  }

  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(5000),
    });
    if (fxRes.ok) {
      const fxData = (await fxRes.json()) as {
        rates?: { KES?: number; EUR?: number; GBP?: number };
      };
      const kesPerUsd = Number(fxData?.rates?.KES);
      const eurPerUsd = Number(fxData?.rates?.EUR);
      const gbpPerUsd = Number(fxData?.rates?.GBP);
      if (Number.isFinite(kesPerUsd) && kesPerUsd > 10) {
        const kesPerEur =
          Number.isFinite(eurPerUsd) && eurPerUsd > 0 ? +(kesPerUsd / eurPerUsd).toFixed(2) : +(kesPerUsd * 1.08).toFixed(2);
        const kesPerGbp =
          Number.isFinite(gbpPerUsd) && gbpPerUsd > 0 ? +(kesPerUsd / gbpPerUsd).toFixed(2) : +(kesPerUsd * 1.27).toFixed(2);
        fxCache = {
          kesPerUsd: +kesPerUsd.toFixed(2),
          kesPerEur,
          kesPerGbp,
          source: 'open.er-api.com (live)',
          updatedAt: new Date().toISOString(),
          fetchedAtMs: Date.now(),
        };
        return {
          kesPerUsd: fxCache.kesPerUsd,
          kesPerEur: fxCache.kesPerEur,
          kesPerGbp: fxCache.kesPerGbp,
          source: fxCache.source,
          updatedAt: fxCache.updatedAt,
        };
      }
    }
  } catch {
    // Fallback below if network FX feed unreachable
  }

  return {
    kesPerUsd: 129.5,
    kesPerEur: 139.86,
    kesPerGbp: 164.47,
    source: 'reference_rate',
    updatedAt: new Date().toISOString(),
  };
}

async function getPayPalAccessToken(
  clientId: string,
  clientSecret: string,
  env: 'live' | 'sandbox',
  forceRefresh = false
): Promise<string> {
  const baseUrl = getPayPalBaseUrl(env);
  const cacheKey = `${baseUrl}:${clientId}`;
  const cached = paypalTokenCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15000),
  });

  const raw = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // non-json response
  }

  if (!res.ok || !parsed?.access_token) {
    const errMsg =
      parsed?.error_description ||
      parsed?.message ||
      `PayPal OAuth failed (HTTP ${res.status}): ${raw.slice(0, 140)}`;
    throw new Error(errMsg);
  }

  const expiresIn = Math.max(120, Number(parsed.expires_in) || 32400);
  paypalTokenCache.set(cacheKey, {
    token: parsed.access_token,
    expiresAt: Date.now() + expiresIn * 1000,
  });
  return parsed.access_token;
}

app.get('/api/paypal/status', async (_req: Request, res: Response) => {
  const clientId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const env: 'live' | 'sandbox' =
    (process.env.PAYPAL_ENV || '').trim().toLowerCase() === 'sandbox' ? 'sandbox' : 'live';
  const fxRates = await getPayPalFxRates();

  res.json({
    configured: Boolean(clientId && clientSecret),
    environment: env,
    supportedPayoutCurrencies: ['USD', 'EUR', 'GBP'],
    fxRates,
    recentPayouts: paypalPayoutLogs.slice(0, 15),
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/paypal/payout', async (req: Request, res: Response) => {
  try {
    const {
      recipientEmail,
      amountKes,
      sourceCurrency = 'KES',
      payoutCurrency = 'USD',
      sourceAccountName,
      notes,
      notifyPhone,
      customClientId,
      customClientSecret,
      customEnv,
    } = req.body || {};

    const cleanEmail = String(recipientEmail || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid recipient PayPal email address (e.g. name@example.com).',
      });
    }

    const numericSourceAmount = Number(amountKes);
    if (!Number.isFinite(numericSourceAmount) || numericSourceAmount <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Please enter a valid transfer amount greater than 0.',
      });
    }

    const resolvedPayoutCurrency: 'USD' | 'EUR' | 'GBP' =
      payoutCurrency === 'EUR' || payoutCurrency === 'GBP' ? payoutCurrency : 'USD';

    const env: 'live' | 'sandbox' =
      customEnv === 'sandbox' ||
      (customEnv !== 'live' && (process.env.PAYPAL_ENV || '').trim().toLowerCase() === 'sandbox')
        ? 'sandbox'
        : 'live';

    const clientId = String(customClientId || process.env.PAYPAL_CLIENT_ID || '').trim();
    const clientSecret = String(
      customClientSecret || process.env.PAYPAL_CLIENT_SECRET || ''
    ).trim();

    if (!clientId || !clientSecret) {
      return res.status(400).json({
        success: false,
        paypalConfigured: false,
        error:
          'PayPal Business Payouts API credentials (Client ID & Client Secret) are not configured. Enter your PayPal REST App Client ID and Secret under PayPal API Settings (or set PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET on the backend) with an approved, funded PayPal Business balance so real funds reflect on the recipient PayPal account.',
      });
    }

    const fxRates = await getPayPalFxRates();
    let fxRate = fxRates.kesPerUsd;
    if (resolvedPayoutCurrency === 'EUR') fxRate = fxRates.kesPerEur;
    if (resolvedPayoutCurrency === 'GBP') fxRate = fxRates.kesPerGbp;

    const convertedValue =
      String(sourceCurrency).toUpperCase() === resolvedPayoutCurrency
        ? +numericSourceAmount.toFixed(2)
        : +(numericSourceAmount / fxRate).toFixed(2);

    if (convertedValue < 1) {
      return res.status(400).json({
        success: false,
        error: `Minimum PayPal payout is ${resolvedPayoutCurrency} 1.00 (at least KES ${Math.ceil(fxRate)} at current rate ${fxRate} KES/${resolvedPayoutCurrency}).`,
      });
    }

    const baseUrl = getPayPalBaseUrl(env);
    let accessToken = await getPayPalAccessToken(clientId, clientSecret, env);

    const timestampEat = getDarajaTimestamp();
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const referenceCode = `PP-${timestampEat.slice(4, 8)}${randomSuffix}`;
    const senderBatchId = `APEX_${Date.now()}_${randomSuffix}`;
    const senderItemId = `ITEM_${Date.now()}_${randomSuffix}`;

    const payoutPayload = {
      sender_batch_header: {
        sender_batch_id: senderBatchId,
        email_subject: `Transfer from Kenyatta & Apex Vault (${referenceCode})`,
        email_message:
          (notes && String(notes).trim()) ||
          `You received ${resolvedPayoutCurrency} ${convertedValue.toFixed(2)} from ${sourceAccountName || 'Kenyatta & Apex Vault'}.`,
      },
      items: [
        {
          recipient_type: 'EMAIL',
          amount: {
            value: convertedValue.toFixed(2),
            currency: resolvedPayoutCurrency,
          },
          note:
            (notes && String(notes).trim().slice(0, 120)) ||
            `Apex Vault transfer (${referenceCode})`,
          sender_item_id: senderItemId,
          receiver: cleanEmail,
        },
      ],
    };

    let ppRes = await fetch(`${baseUrl}/v1/payments/payouts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(payoutPayload),
    });

    if (ppRes.status === 401) {
      accessToken = await getPayPalAccessToken(clientId, clientSecret, env, true);
      ppRes = await fetch(`${baseUrl}/v1/payments/payouts`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify(payoutPayload),
      });
    }

    const ppData = (await ppRes.json()) as any;
    if (!ppRes.ok || !ppData?.batch_header?.payout_batch_id) {
      const detailMsg =
        ppData?.details?.[0]?.issue ||
        ppData?.details?.[0]?.description ||
        ppData?.message ||
        ppData?.error_description ||
        `PayPal rejected payout request (HTTP ${ppRes.status})`;
      return res.status(400).json({
        success: false,
        paypalConfigured: true,
        error: `PayPal Payout Error (${ppData?.name || ppRes.status}): ${detailMsg}`,
        paypalResponse: ppData,
      });
    }

    const payoutBatchId = String(ppData.batch_header.payout_batch_id);
    let batchStatus = String(ppData.batch_header.batch_status || 'PENDING');
    let itemStatus = 'PENDING';
    let payoutItemId: string | undefined;
    let paypalTransactionId: string | undefined;
    let paypalFee: string | undefined;
    let itemErrorMessage: string | undefined;

    // Poll PayPal batch endpoint briefly (up to 3 checks) to capture immediate SUCCESS / FAILED / INSUFFICIENT_FUNDS
    for (let attempt = 0; attempt < 3; attempt++) {
      await new Promise((r) => setTimeout(r, 1100));
      try {
        const checkRes = await fetch(`${baseUrl}/v1/payments/payouts/${payoutBatchId}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10000),
        });
        if (!checkRes.ok) continue;
        const checkData = (await checkRes.json()) as any;
        batchStatus = String(checkData?.batch_header?.batch_status || batchStatus);
        const item = checkData?.items?.[0];
        if (item) {
          itemStatus = String(item.transaction_status || itemStatus);
          payoutItemId = item.payout_item_id || payoutItemId;
          paypalTransactionId = item.transaction_id || paypalTransactionId;
          if (item.payout_item_fee?.value) {
            paypalFee = `${item.payout_item_fee.currency || resolvedPayoutCurrency} ${item.payout_item_fee.value}`;
          }
          if (item.errors?.message || item.errors?.name) {
            itemErrorMessage = `${item.errors.name ? item.errors.name + ': ' : ''}${item.errors.message || ''}`;
          }
        }
        if (['SUCCESS', 'FAILED', 'BLOCKED', 'DENIED', 'RETURNED', 'REFUNDED', 'REVERSED', 'UNCLAIMED'].includes(itemStatus)) {
          break;
        }
      } catch {
        // ignore transient poll hiccup
      }
    }

    const failedStatuses = ['FAILED', 'BLOCKED', 'DENIED', 'CANCELED'];
    if (failedStatuses.includes(itemStatus) || batchStatus === 'DENIED') {
      const failReason =
        itemErrorMessage ||
        `PayPal did not complete the transfer (Batch: ${batchStatus}, Item: ${itemStatus}). Ensure your PayPal Business account has real funds and Payouts enabled.`;
      recordPayPalPayout({
        id: `PP-REC-${Date.now()}`,
        referenceCode,
        payoutBatchId,
        payoutItemId,
        paypalTransactionId,
        senderBatchId,
        recipientEmail: cleanEmail,
        sourceAccountName: String(sourceAccountName || 'Kenyatta & Apex Vault'),
        amountKes: +numericSourceAmount.toFixed(2),
        payoutAmount: convertedValue,
        payoutCurrency: resolvedPayoutCurrency,
        fxRate,
        paypalFee,
        environment: env,
        batchStatus,
        itemStatus,
        errorMessage: failReason,
        mobileSmsSent: false,
        notes: notes ? String(notes).trim() : undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      return res.status(400).json({
        success: false,
        paypalConfigured: true,
        payoutBatchId,
        batchStatus,
        itemStatus,
        error: failReason,
      });
    }

    const formattedKes = numericSourceAmount.toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const smsText = `${referenceCode} Confirmed. KES ${formattedKes} (${resolvedPayoutCurrency} ${convertedValue.toFixed(2)}) sent to PayPal ${cleanEmail} on ${formatEatSmsDateTime()}. Batch: ${payoutBatchId}${paypalTransactionId ? ` · Tx: ${paypalTransactionId}` : ''}.`;

    let mobileSmsSent = false;
    let smsProvider: string | undefined;
    let smsEnvironment: 'sandbox' | 'production' | undefined;
    let smsMessageId: string | undefined;
    let smsDeliveryStatus: string | undefined;
    let smsCost: string | undefined;

    const targetNotifyPhone = formatSafaricomPhone(
      String(notifyPhone || DEFAULT_REGISTERED_PHONE)
    );
    if (targetNotifyPhone && isValidKenyanSafaricomPhone(targetNotifyPhone)) {
      const smsOut = await tryDispatchMobileSmsConfirmation(targetNotifyPhone, smsText, {
        deduplicationKey: `tx:paypal:${payoutBatchId}`,
        kind: 'paypal_payout',
        referenceCode,
      });
      mobileSmsSent = smsOut.sent;
      smsProvider = smsOut.provider;
      smsEnvironment = smsOut.environment;
      smsMessageId = smsOut.messageId;
      smsDeliveryStatus = smsOut.deliveryStatus;
      smsCost = smsOut.cost;
    }

    const record: PayPalPayoutRecord = {
      id: `PP-REC-${Date.now()}`,
      referenceCode,
      payoutBatchId,
      payoutItemId,
      paypalTransactionId,
      senderBatchId,
      recipientEmail: cleanEmail,
      sourceAccountName: String(sourceAccountName || 'Kenyatta & Apex Vault'),
      amountKes: +numericSourceAmount.toFixed(2),
      payoutAmount: convertedValue,
      payoutCurrency: resolvedPayoutCurrency,
      fxRate,
      paypalFee,
      environment: env,
      batchStatus,
      itemStatus,
      mobileSmsSent,
      smsText,
      smsProvider,
      smsEnvironment,
      smsMessageId,
      smsDeliveryStatus,
      smsCost,
      notes: notes ? String(notes).trim() : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    recordPayPalPayout(record);

    console.log(
      `PayPal Payout [${env}] batch=${payoutBatchId} status=${batchStatus}/${itemStatus} ${resolvedPayoutCurrency} ${convertedValue.toFixed(2)} -> ${cleanEmail}`
    );

    return res.json({
      success: true,
      paypalConfigured: true,
      ...record,
      message:
        itemStatus === 'SUCCESS'
          ? `PayPal confirmed delivery of ${resolvedPayoutCurrency} ${convertedValue.toFixed(2)} to ${cleanEmail} (Transaction ID: ${paypalTransactionId || payoutBatchId}).`
          : `PayPal accepted payout (${batchStatus} / ${itemStatus}) of ${resolvedPayoutCurrency} ${convertedValue.toFixed(2)} to ${cleanEmail}. Batch ID: ${payoutBatchId}.`,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: (err as Error).message || 'PayPal transfer failed.',
    });
  }
});

app.post('/api/paypal/payout-status', async (req: Request, res: Response) => {
  try {
    const { payoutBatchId, customClientId, customClientSecret, customEnv } = req.body || {};
    if (!payoutBatchId) {
      return res.status(400).json({ success: false, error: 'payoutBatchId is required.' });
    }
    const existing = paypalPayoutLogs.find((p) => p.payoutBatchId === String(payoutBatchId));
    const env: 'live' | 'sandbox' =
      customEnv === 'sandbox' || existing?.environment === 'sandbox'
        ? 'sandbox'
        : (process.env.PAYPAL_ENV || '').trim().toLowerCase() === 'sandbox'
        ? 'sandbox'
        : 'live';
    const clientId = String(customClientId || process.env.PAYPAL_CLIENT_ID || '').trim();
    const clientSecret = String(
      customClientSecret || process.env.PAYPAL_CLIENT_SECRET || ''
    ).trim();

    if (!clientId || !clientSecret) {
      if (existing) {
        return res.json({ success: true, ...existing });
      }
      return res.status(400).json({
        success: false,
        error: 'PayPal API credentials are required to poll payout status.',
      });
    }

    const baseUrl = getPayPalBaseUrl(env);
    const token = await getPayPalAccessToken(clientId, clientSecret, env);
    const checkRes = await fetch(`${baseUrl}/v1/payments/payouts/${String(payoutBatchId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12000),
    });
    const checkData = (await checkRes.json()) as any;
    if (!checkRes.ok) {
      return res.status(400).json({
        success: false,
        error: checkData?.message || `PayPal status check failed (HTTP ${checkRes.status})`,
      });
    }

    const batchStatus = String(checkData?.batch_header?.batch_status || 'PENDING');
    const item = checkData?.items?.[0];
    const itemStatus = String(item?.transaction_status || existing?.itemStatus || 'PENDING');
    const paypalTransactionId = item?.transaction_id || existing?.paypalTransactionId;
    const payoutItemId = item?.payout_item_id || existing?.payoutItemId;
    const paypalFee = item?.payout_item_fee?.value
      ? `${item.payout_item_fee.currency} ${item.payout_item_fee.value}`
      : existing?.paypalFee;
    const errorMessage = item?.errors?.message || existing?.errorMessage;

    if (existing) {
      existing.batchStatus = batchStatus;
      existing.itemStatus = itemStatus;
      existing.paypalTransactionId = paypalTransactionId;
      existing.payoutItemId = payoutItemId;
      existing.paypalFee = paypalFee;
      existing.errorMessage = errorMessage;
      existing.updatedAt = new Date().toISOString();
      persistPayPalPayouts();
    }

    return res.json({
      success: true,
      payoutBatchId: String(payoutBatchId),
      batchStatus,
      itemStatus,
      paypalTransactionId,
      payoutItemId,
      paypalFee,
      errorMessage,
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: (err as Error).message || 'Could not query PayPal payout status.',
    });
  }
});

app.post('/api/paypal/webhook', (req: Request, res: Response) => {
  try {
    const eventType = String(req.body?.event_type || '');
    const resource = req.body?.resource || {};
    const batchId =
      resource?.payout_batch_id || resource?.batch_header?.payout_batch_id || '';
    const itemStatus = resource?.transaction_status || '';
    const txId = resource?.transaction_id || '';
    if (batchId) {
      const existing = paypalPayoutLogs.find((p) => p.payoutBatchId === String(batchId));
      if (existing) {
        if (itemStatus) existing.itemStatus = String(itemStatus);
        if (txId) existing.paypalTransactionId = String(txId);
        if (eventType.includes('SUCCEEDED')) existing.itemStatus = 'SUCCESS';
        if (eventType.includes('FAILED')) existing.itemStatus = 'FAILED';
        existing.updatedAt = new Date().toISOString();
        persistPayPalPayouts();
        ussdService.broadcastCustomEvent('paypal_payout_update', existing);
      }
    }
  } catch (err) {
    console.warn('PayPal webhook parse notice:', (err as Error).message);
  }
  res.json({ received: true });
});

// Ensure unmatched /api/* routes always return JSON instead of SPA HTML
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: 'API endpoint not found.' });
});

// Vite middleware mounting in development
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
    console.log(
      `Safaricom M-Pesa Short Code: ${MPESA_SHORTCODE} (${MPESA_ENV}) | EAT Time: ${getDarajaTimestamp()}`
    );
  });
}

startServer();
