import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  BankAccount,
  Transaction,
  PushNotification,
  RegisteredMpesa,
  RegisteredBank,
  RegisteredCard,
  RegisteredWallet,
  SecurityConfig,
  Currency,
  PaymentChannel,
} from '../types/banking';
import { calculateFee } from '../utils/feeCalculator';
import { formatKenyaSmsTimestamp, generateReferenceCode } from '../utils/formatters';
import { playNotificationChime, sendBrowserPushNotification } from '../utils/soundAndPush';

const STORAGE_KEY_PREFIX = 'apex_banking_';
const DEFAULT_REGISTERED_PHONE = '+254797736534';
const LEGACY_PLACEHOLDER_PHONES = new Set(['+254712345678', '254712345678', '0712345678', '+254 712 345 678']);

function isLegacyPlaceholderPhone(phone?: string): boolean {
  if (!phone) return true;
  const compact = phone.replace(/\s+/g, '');
  return LEGACY_PLACEHOLDER_PHONES.has(phone.trim()) || LEGACY_PLACEHOLDER_PHONES.has(compact);
}

const INITIAL_ACCOUNTS: BankAccount[] = [
  {
    id: 'main',
    name: 'Primary Checking Account',
    type: 'checking',
    accountNumber: 'KE98-APEX-0042198',
    currency: 'KES',
    balance: 0.0, // Initial zero balance as requested
    availableBalance: 0.0,
    status: 'active',
    description: 'Everyday transactional checking account with instant clearing',
  },
  {
    id: 'savings',
    name: 'High-Yield Growth Savings',
    type: 'savings',
    accountNumber: 'KE98-APEX-7719203',
    currency: 'KES',
    balance: 0.0, // Initial zero balance as requested
    availableBalance: 0.0,
    status: 'active',
    description: 'Earning 11.5% APY compounding daily with liquidity',
  },
  {
    id: 'vault',
    name: 'Emergency Treasury Vault',
    type: 'vault',
    accountNumber: 'KE98-APEX-9920144',
    currency: 'KES',
    balance: 0.0, // Initial zero balance as requested
    availableBalance: 0.0,
    status: 'active',
    description: 'Locked emergency reserve with enhanced two-factor authorization',
  },
];

const INITIAL_MPESA: RegisteredMpesa[] = [
  {
    id: 'mp-1',
    phoneNumber: DEFAULT_REGISTERED_PHONE,
    label: 'Primary Safaricom Handset',
    isDefault: true,
    verified: true,
  },
  {
    id: 'mp-2',
    phoneNumber: '+254 798 123 456',
    label: 'Business Safaricom Line',
    isDefault: false,
    verified: true,
  },
];

const INITIAL_BANKS: RegisteredBank[] = [
  {
    id: 'bk-1',
    bankName: 'Equity Bank Kenya',
    accountNumber: '0610179711553',
    routingCode: 'EQBLKENA',
    accountHolder: 'Nancy Kenedy',
    isDefault: true,
  },
  {
    id: 'bk-2',
    bankName: 'KCB Bank Kenya',
    accountNumber: '110293847291',
    routingCode: 'KCBLKENX',
    accountHolder: 'Nancy Kenedy',
    isDefault: false,
  },
  {
    id: 'bk-3',
    bankName: 'Standard Chartered',
    accountNumber: '870019283741',
    routingCode: 'SCBLKENA',
    accountHolder: 'Nancy Kenedy',
    isDefault: false,
  },
];

const INITIAL_CARDS: RegisteredCard[] = [
  {
    id: 'cd-1',
    brand: 'visa',
    last4: '4242',
    expiryMonth: '08',
    expiryYear: '29',
    cardholderName: 'Nancy Kenedy',
    isDefault: true,
  },
  {
    id: 'cd-2',
    brand: 'mastercard',
    last4: '8819',
    expiryMonth: '11',
    expiryYear: '28',
    cardholderName: 'Nancy Kenedy',
    isDefault: false,
  },
];

const INITIAL_WALLETS: RegisteredWallet[] = [
  {
    id: 'wl-1',
    provider: 'apple_pay',
    emailOrId: 'Nancy’s iPhone 16 Pro',
    isDefault: true,
  },
  {
    id: 'wl-2',
    provider: 'paypal',
    emailOrId: 'nancy.kenedy@vault.bank',
    isDefault: false,
  },
  {
    id: 'wl-3',
    provider: 'chipper',
    emailOrId: '@nancyk',
    isDefault: false,
  },
];

const INITIAL_SECURITY: SecurityConfig = {
  requireTwoFactor: true,
  preferredTwoFactor: 'sms_otp',
  registeredPhone: DEFAULT_REGISTERED_PHONE,
  transactionPin: '1234',
  soundAlerts: true,
  browserNotifications: true,
};

interface BankingContextType {
  accounts: BankAccount[];
  transactions: Transaction[];
  notifications: PushNotification[];
  registeredMpesa: RegisteredMpesa[];
  registeredBanks: RegisteredBank[];
  registeredCards: RegisteredCard[];
  registeredWallets: RegisteredWallet[];
  securityConfig: SecurityConfig;
  primaryMpesaPhone: string;
  setPrimaryMpesaPhone: (phone: string, label?: string) => void;
  activeCurrency: Currency;
  setActiveCurrency: (cur: Currency) => void;
  isBalanceUnlocked: boolean;
  lastBalanceCheckAt: string | null;
  unlockBalanceWithPin: (
    pin: string,
    options?: { sendSms?: boolean; accountId?: string }
  ) => Promise<{
    success: boolean;
    error?: string;
    referenceCode?: string;
    smsText?: string;
    smsSent?: boolean;
    smsProvider?: string;
    smsEnvironment?: 'sandbox' | 'production';
    messageId?: string;
  }>;
  lockBalance: () => void;
  sendPushSmsToDefaultNumber: (options?: {
    customMessage?: string;
    title?: string;
    referenceCode?: string;
    phoneOverride?: string;
  }) => Promise<{
    success: boolean;
    phone: string;
    smsText: string;
    referenceCode: string;
    provider?: string;
    environment?: 'sandbox' | 'production';
    messageId?: string;
    statusCode?: number;
    deliveryStatus?: string;
    cost?: string;
    detail?: string;
    error?: string;
  }>;
  smsSenderId: string;
  setSmsSenderId: (senderId: string) => void;
  sendTestLiveSms: (phoneOverride?: string, senderIdOverride?: string) => Promise<{
    success: boolean;
    phone: string;
    smsText: string;
    referenceCode: string;
    provider?: string;
    environment?: 'sandbox' | 'production';
    messageId?: string;
    statusCode?: number;
    deliveryStatus?: string;
    cost?: string;
    detail?: string;
    timestamp?: string;
    error?: string;
  }>;
  // Transaction actions
  executeDeposit: (params: {
    accountId: string;
    channel: PaymentChannel;
    methodDetail: string;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
    customRefCode?: string;
    checkoutRequestId?: string;
    verifiedByDaraja?: boolean;
    isSimulated?: boolean;
  }) => Promise<Transaction>;
  executeWithdrawal: (params: {
    accountId: string;
    channel: PaymentChannel;
    destinationDetail: string;
    mpesaPhone?: string;
    b2cOptions?: {
      customB2cShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customCommandId?: 'BusinessPayment' | 'SalaryPayment' | 'PromotionPayment';
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    simulateOnly?: boolean;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
    customRefCode?: string;
  }) => Promise<Transaction>;
  executeTransfer: (params: {
    sourceAccountId: string;
    targetAccountId: string;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }) => Promise<Transaction>;
  executeBankTransfer: (params: {
    sourceAccountId: string;
    bankName?: string;
    bankPaybill?: string;
    accountNumber?: string;
    routingCode?: string;
    accountHolder?: string;
    amount: number;
    mobileTransactionCode?: string;
    syncLatestMobileRecord?: boolean;
    notifyPhone?: string;
    executeLiveSettlement?: boolean;
    b2bOptions?: {
      customB2bShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }) => Promise<Transaction>;
  executeTillTransfer: (params: {
    sourceAccountId: string;
    operationType?: 'transfer' | 'withdrawal';
    tillNumber?: string;
    storeNumber?: string;
    tillName?: string;
    amount: number;
    mobileTransactionCode?: string;
    syncLatestMobileRecord?: boolean;
    notifyPhone?: string;
    executeLiveSettlement?: boolean;
    b2bOptions?: {
      customB2bShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }) => Promise<Transaction>;
  executePayPalTransfer: (params: {
    sourceAccountId: string;
    recipientEmail: string;
    amount: number;
    payoutCurrency?: 'USD' | 'EUR' | 'GBP';
    notes?: string;
    notifyPhone?: string;
    paypalOptions?: {
      customClientId?: string;
      customClientSecret?: string;
      customEnv?: 'live' | 'sandbox';
    };
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }) => Promise<Transaction>;
  updateTransactionReference: (txId: string, newReferenceCode: string) => void;
  // Management actions
  addMpesaNumber: (phone: string, label: string) => void;
  removeMpesaNumber: (id: string) => void;
  addBankAccount: (bankName: string, accountNumber: string, routingCode: string, accountHolder: string) => void;
  removeBankAccount: (id: string) => void;
  addCard: (card: Omit<RegisteredCard, 'id' | 'isDefault'>) => void;
  removeCard: (id: string) => void;
  addWallet: (provider: RegisteredWallet['provider'], emailOrId: string) => void;
  removeWallet: (id: string) => void;
  updateSecurityConfig: (partial: Partial<SecurityConfig>) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  dismissNotificationToast: (id: string) => void;
  activeToast: PushNotification | null;
  resetAllBalancesToZero: () => void;
  serverSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  serverSyncedAt: string | null;
  serverTotalBalance: number | null;
  syncWithServerNow: () => Promise<void>;
}

const BankingContext = createContext<BankingContextType | null>(null);

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function saveToStorage<T>(key: string, data: T): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + key, JSON.stringify(data));
  } catch {
    // Storage quota or disabled
  }
}

export const BankingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [accounts, setAccounts] = useState<BankAccount[]>(() =>
    loadFromStorage('accounts', INITIAL_ACCOUNTS)
  );
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    loadFromStorage('transactions', [])
  );
  const [notifications, setNotifications] = useState<PushNotification[]>(() =>
    loadFromStorage('notifications', [])
  );
  const [activeToast, setActiveToast] = useState<PushNotification | null>(null);

  const [registeredMpesa, setRegisteredMpesa] = useState<RegisteredMpesa[]>(() => {
    const saved = loadFromStorage('mpesa', INITIAL_MPESA);
    return saved.map((m) =>
      m.id === 'mp-1' && isLegacyPlaceholderPhone(m.phoneNumber)
        ? { ...m, phoneNumber: DEFAULT_REGISTERED_PHONE, label: 'Primary Safaricom Handset', isDefault: true }
        : m
    );
  });
  const [registeredBanks, setRegisteredBanks] = useState<RegisteredBank[]>(() => {
    const saved = loadFromStorage('banks', INITIAL_BANKS);
    return saved.map((b) =>
      b.id === 'bk-1' && b.accountNumber === '0140293849102'
        ? { ...b, accountNumber: '0610179711553', bankName: 'Equity Bank Kenya', routingCode: 'EQBLKENA' }
        : b
    );
  });
  const [registeredCards, setRegisteredCards] = useState<RegisteredCard[]>(() =>
    loadFromStorage('cards', INITIAL_CARDS)
  );
  const [registeredWallets, setRegisteredWallets] = useState<RegisteredWallet[]>(() =>
    loadFromStorage('wallets', INITIAL_WALLETS)
  );
  const [securityConfig, setSecurityConfig] = useState<SecurityConfig>(() => {
    const saved = loadFromStorage('security', INITIAL_SECURITY);
    if (isLegacyPlaceholderPhone(saved.registeredPhone)) {
      return { ...saved, registeredPhone: DEFAULT_REGISTERED_PHONE };
    }
    return saved;
  });
  const [primaryMpesaPhone, setPrimaryMpesaPhoneState] = useState<string>(() => {
    const saved = loadFromStorage('primary_mpesa_phone', '');
    if (saved && !isLegacyPlaceholderPhone(saved)) return saved;
    saveToStorage('primary_mpesa_phone', DEFAULT_REGISTERED_PHONE);
    return DEFAULT_REGISTERED_PHONE;
  });
  const dispatchedSmsKeysRef = useRef<Set<string>>(new Set());
  const [activeCurrency, setActiveCurrency] = useState<Currency>('KES');
  const [isBalanceUnlocked, setIsBalanceUnlocked] = useState<boolean>(false);
  const [lastBalanceCheckAt, setLastBalanceCheckAt] = useState<string | null>(null);
  const [smsSenderId, setSmsSenderIdState] = useState<string>(() =>
    loadFromStorage('sms_sender_id', '')
  );

  const setSmsSenderId = (senderId: string) => {
    const cleaned = senderId.trim();
    setSmsSenderIdState(cleaned);
    saveToStorage('sms_sender_id', cleaned);
  };

  const suppressUssdSyncRef = useRef(false);
  const hasBootstrappedSyncRef = useRef(false);
  const isResettingRef = useRef(false);
  const lastLocalMutationAtRef = useRef<number>(
    loadFromStorage<number>('last_local_mutation_at', 0)
  );
  const [serverSyncStatus, setServerSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [serverSyncedAt, setServerSyncedAt] = useState<string | null>(null);
  const [serverTotalBalance, setServerTotalBalance] = useState<number | null>(null);

  const accountsRef = useRef(accounts);
  const transactionsRef = useRef(transactions);
  const pinRef = useRef(securityConfig.transactionPin);
  const phoneRef = useRef(primaryMpesaPhone);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);
  useEffect(() => {
    transactionsRef.current = transactions;
  }, [transactions]);
  useEffect(() => {
    pinRef.current = securityConfig.transactionPin;
  }, [securityConfig.transactionPin]);
  useEffect(() => {
    phoneRef.current = primaryMpesaPhone;
  }, [primaryMpesaPhone]);

  // Persistence side effects
  useEffect(() => saveToStorage('accounts', accounts), [accounts]);
  useEffect(() => saveToStorage('transactions', transactions), [transactions]);
  useEffect(() => saveToStorage('notifications', notifications), [notifications]);
  useEffect(() => saveToStorage('mpesa', registeredMpesa), [registeredMpesa]);
  useEffect(() => saveToStorage('banks', registeredBanks), [registeredBanks]);
  useEffect(() => saveToStorage('cards', registeredCards), [registeredCards]);
  useEffect(() => saveToStorage('wallets', registeredWallets), [registeredWallets]);
  useEffect(() => saveToStorage('security', securityConfig), [securityConfig]);

  const pushBrowserStateToServer = async (options?: { force?: boolean; reset?: boolean }) => {
    setServerSyncStatus('syncing');
    const mutationTs = Date.now();
    lastLocalMutationAtRef.current = mutationTs;
    saveToStorage('last_local_mutation_at', mutationTs);
    try {
      const res = await fetch('/api/vault/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accounts: accountsRef.current,
          transactions: transactionsRef.current,
          transactionPin: pinRef.current,
          registeredPhone: phoneRef.current,
          force: options?.force ?? true,
          reset: options?.reset ?? false,
          clientMutationAt: mutationTs,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setServerSyncStatus('synced');
        setServerSyncedAt(data.lastSyncedAt || new Date().toISOString());
        if (typeof data.totalBalance === 'number') {
          setServerTotalBalance(data.totalBalance);
        }
      } else {
        setServerSyncStatus('error');
      }
    } catch {
      setServerSyncStatus('error');
    }
  };

  const syncWithServerNow = async () => {
    setServerSyncStatus('syncing');
    try {
      const getRes = await fetch('/api/vault');
      if (!getRes.ok) {
        await pushBrowserStateToServer({ force: true });
        return;
      }
      const serverData = await getRes.json();
      const localAccounts = accountsRef.current;
      const localTransactions = transactionsRef.current;
      const localTotal = localAccounts.reduce((s, a) => s + Number(a.balance || 0), 0);
      const localHasData = localTotal > 0 || localTransactions.length > 0;
      const serverTotal = Number(serverData.totalBalance || 0);
      const serverHasData =
        Boolean(serverData.hasSyncedData) &&
        (serverTotal > 0 || (Array.isArray(serverData.transactions) && serverData.transactions.length > 0));
      const serverMutationAt = Number(serverData.lastServerMutationAt || 0);
      const localMutationAt = lastLocalMutationAtRef.current;

      if (
        serverHasData &&
        (!localHasData || serverMutationAt > localMutationAt) &&
        Array.isArray(serverData.accounts)
      ) {
        suppressUssdSyncRef.current = true;
        setAccounts((prev) =>
          prev.map((acc) => {
            const updated = serverData.accounts.find((u: any) => u.id === acc.id);
            return updated
              ? {
                  ...acc,
                  balance: Number(updated.balance),
                  availableBalance: Number(updated.availableBalance ?? updated.balance),
                }
              : acc;
          })
        );
        if (Array.isArray(serverData.transactions)) {
          setTransactions((prev) => {
            const byId = new Map<string, Transaction>();
            for (const tx of prev) byId.set(tx.id, tx);
            for (const incoming of serverData.transactions) {
              if (!incoming?.id) continue;
              const existing = byId.get(incoming.id);
              byId.set(incoming.id, { ...(existing || {}), ...incoming });
            }
            return Array.from(byId.values()).sort(
              (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            );
          });
        }
        setServerSyncStatus('synced');
        setServerSyncedAt(serverData.lastSyncedAt || new Date().toISOString());
        setServerTotalBalance(serverTotal);
      } else {
        await pushBrowserStateToServer({ force: true });
      }
    } catch {
      setServerSyncStatus('error');
    }
  };

  // Bootstrap bidirectional browser <-> server sync on initial mount and on tab focus
  useEffect(() => {
    let active = true;
    const runBootstrap = async () => {
      await syncWithServerNow();
      if (active) {
        hasBootstrappedSyncRef.current = true;
      }
    };
    void runBootstrap();

    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncWithServerNow();
      }
    };
    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      active = false;
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, []);

  // Keep server vault state & PIN synchronized whenever browser state changes
  useEffect(() => {
    if (!hasBootstrappedSyncRef.current) return;
    if (suppressUssdSyncRef.current) {
      suppressUssdSyncRef.current = false;
      return;
    }
    const isReset = isResettingRef.current;
    isResettingRef.current = false;
    void pushBrowserStateToServer({ force: true, reset: isReset });
  }, [accounts, transactions, securityConfig.transactionPin, primaryMpesaPhone]);

  // Subscribe to real-time USSD & Daraja callback updates over SSE
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/ussd/events');

    const handleVaultUpdate = (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data);
        if (!Array.isArray(data?.accounts)) return;
        suppressUssdSyncRef.current = true;
        setAccounts((prev) =>
          prev.map((acc) => {
            const updated = data.accounts.find((u: any) => u.id === acc.id);
            return updated
              ? {
                  ...acc,
                  balance: Number(updated.balance),
                  availableBalance: Number(updated.availableBalance ?? updated.balance),
                }
              : acc;
          })
        );
        if (Array.isArray(data.transactions)) {
          setTransactions((prev) => {
            const byId = new Map<string, Transaction>();
            for (const tx of prev) byId.set(tx.id, tx);
            for (const incoming of data.transactions) {
              if (!incoming?.id) continue;
              const existing = byId.get(incoming.id);
              byId.set(incoming.id, {
                ...(existing || {}),
                ...incoming,
              });
            }
            return Array.from(byId.values()).sort(
              (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            );
          });
        }
      } catch {
        // ignore malformed SSE packet
      }
    };

    es.addEventListener('vault_update', handleVaultUpdate as EventListener);
    return () => {
      es.removeEventListener('vault_update', handleVaultUpdate as EventListener);
      es.close();
    };
  }, []);

  const fmtSmsMoney = (amt: number, cur: Currency): string => {
    const formatted = Number(amt || 0).toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${cur} ${formatted}`;
  };

  // Push notification dispatcher
  const pushAlert = (
    title: string,
    message: string,
    type: PushNotification['type'],
    txId?: string,
    amount?: number,
    currency?: Currency,
    meta?: {
      smsText?: string;
      referenceCode?: string;
      senderTag?: string;
      smsSent?: boolean;
      smsProvider?: string;
      smsEnvironment?: 'sandbox' | 'production';
      smsMessageId?: string;
      smsDeliveryStatus?: string;
    }
  ) => {
    const newNotif: PushNotification = {
      id: 'notif-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      title,
      message,
      timestamp: new Date().toISOString(),
      type,
      read: false,
      transactionId: txId,
      amount,
      currency,
      smsText: meta?.smsText,
      referenceCode: meta?.referenceCode,
      senderTag: meta?.senderTag,
      smsSent: meta?.smsSent,
      smsProvider: meta?.smsProvider,
      smsEnvironment: meta?.smsEnvironment,
      smsMessageId: meta?.smsMessageId,
      smsDeliveryStatus: meta?.smsDeliveryStatus,
    };

    setNotifications((prev) => [newNotif, ...prev]);
    setActiveToast(newNotif);

    // Audio chime
    if (securityConfig.soundAlerts) {
      if (type === 'deposit') playNotificationChime('deposit');
      else if (type === 'withdrawal') playNotificationChime('withdrawal');
      else playNotificationChime('alert');
    }

    // OS level browser notification
    if (securityConfig.browserNotifications) {
      sendBrowserPushNotification(title, meta?.smsText || message);
    }

    // Auto dismiss toast after 9.5 seconds so realistic SMS details remain readable
    setTimeout(() => {
      setActiveToast((current) => (current?.id === newNotif.id ? null : current));
    }, 9500);
  };

  const getDefaultSmsPhone = (override?: string): string => {
    return (
      override ||
      primaryMpesaPhone ||
      securityConfig.registeredPhone ||
      DEFAULT_REGISTERED_PHONE
    ).trim();
  };

  const safeParseApiJson = async (res: Response): Promise<any> => {
    const rawText = await res.text();
    const trimmed = rawText.trim();
    if (!trimmed) return {};
    try {
      return JSON.parse(trimmed);
    } catch {
      const looksLikeHtml = trimmed.startsWith('<') || /<!doctype/i.test(trimmed);
      return {
        success: false,
        sent: false,
        error: looksLikeHtml
          ? `Server returned an HTML page (HTTP ${res.status}) instead of JSON. Please wait a moment and retry.`
          : `Invalid server response (HTTP ${res.status}): ${trimmed.slice(0, 140)}`,
      };
    }
  };

  const dispatchRealTimeSms = async (params: {
    phoneNumber: string;
    message: string;
    referenceCode: string;
    amount?: number;
    currency?: Currency;
    type?: string;
    checkoutRequestId?: string;
    transactionKey?: string;
    verified?: boolean;
  }): Promise<{
    sent: boolean;
    deduplicated?: boolean;
    phone: string;
    provider?: string;
    environment?: 'sandbox' | 'production';
    messageId?: string;
    statusCode?: number;
    deliveryStatus?: string;
    cost?: string;
    detail?: string;
    smsText: string;
  }> => {
    const cleanPhone = params.phoneNumber.trim();
    if (!cleanPhone) {
      return {
        sent: false,
        phone: '',
        smsText: params.message,
        detail: 'No default phone number configured.',
      };
    }
    if (params.verified === false) {
      return {
        sent: false,
        phone: cleanPhone,
        smsText: params.message,
        detail: 'Transaction not verified as completed.',
      };
    }

    const dedupKey = params.transactionKey?.trim();
    if (dedupKey) {
      if (dispatchedSmsKeysRef.current.has(dedupKey)) {
        return {
          sent: true,
          deduplicated: true,
          phone: cleanPhone,
          smsText: params.message,
          deliveryStatus: 'DuplicateSuppressed',
          detail: 'Duplicate client SMS prevented.',
        };
      }
      dispatchedSmsKeysRef.current.add(dedupKey);
    }

    try {
      const res = await fetch('/api/sms/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: cleanPhone,
          referenceCode: params.referenceCode,
          amount: params.amount ?? 0,
          currency: params.currency ?? activeCurrency,
          message: params.message,
          type: params.type,
          checkoutRequestId: params.checkoutRequestId,
          transactionKey: dedupKey,
          verified: params.verified ?? true,
          senderId: smsSenderId || undefined,
        }),
      });
      const data = await safeParseApiJson(res);
      const sentOk = Boolean(res.ok && data?.sent);
      if (!sentOk && dedupKey && !data?.deduplicated) {
        dispatchedSmsKeysRef.current.delete(dedupKey);
      }
      return {
        sent: sentOk,
        deduplicated: Boolean(data?.deduplicated),
        phone: data?.phone || cleanPhone,
        provider: data?.provider,
        environment: data?.environment,
        messageId: data?.messageId,
        statusCode: data?.statusCode,
        deliveryStatus: data?.deliveryStatus,
        cost: data?.cost,
        detail: data?.detail || data?.error,
        smsText: data?.smsText || params.message,
      };
    } catch (err) {
      if (dedupKey) dispatchedSmsKeysRef.current.delete(dedupKey);
      return {
        sent: false,
        phone: cleanPhone,
        smsText: params.message,
        detail: (err as Error).message || 'Network error dispatching SMS.',
      };
    }
  };

  const sendPushSmsToDefaultNumber = async (options?: {
    customMessage?: string;
    title?: string;
    referenceCode?: string;
    phoneOverride?: string;
  }) => {
    const targetPhone = getDefaultSmsPhone(options?.phoneOverride);
    const ref =
      options?.referenceCode ||
      `SMS${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const eatTime = formatKenyaSmsTimestamp();
    const smsBody =
      options?.customMessage?.trim() ||
      `${ref} Confirmed. Kenyatta & Apex Vault real-time SMS alert active for ${targetPhone} on ${eatTime}. Till 1878889 (Store 1411049) & Equity Acc 0610179711553 ready. Transaction cost, ${activeCurrency} 0.00.`;

    if (!targetPhone) {
      return {
        success: false,
        phone: '',
        smsText: smsBody,
        referenceCode: ref,
        error: 'No default mobile number is registered above.',
      };
    }

    const outcome = await dispatchRealTimeSms({
      phoneNumber: targetPhone,
      message: smsBody,
      referenceCode: ref,
      amount: 0,
      currency: activeCurrency,
      type: 'system',
      transactionKey: `push:${ref}`,
      verified: true,
    });

    pushAlert(
      options?.title ||
        (outcome.sent
          ? `Real-Time Push SMS Dispatched to ${outcome.phone}`
          : `Push SMS Notice (${outcome.phone})`),
      outcome.smsText,
      'system',
      undefined,
      undefined,
      activeCurrency,
      {
        smsText: outcome.smsText,
        referenceCode: ref,
        senderTag: 'APEX VAULT · SMS',
        smsSent: outcome.sent,
        smsProvider: outcome.provider,
        smsEnvironment: outcome.environment,
        smsMessageId: outcome.messageId,
        smsDeliveryStatus: outcome.deliveryStatus,
      }
    );

    return {
      success: outcome.sent,
      phone: outcome.phone,
      smsText: outcome.smsText,
      referenceCode: ref,
      provider: outcome.provider,
      environment: outcome.environment,
      messageId: outcome.messageId,
      statusCode: outcome.statusCode,
      deliveryStatus: outcome.deliveryStatus,
      cost: outcome.cost,
      detail: outcome.detail,
      error: outcome.sent ? undefined : outcome.detail,
    };
  };

  const sendTestLiveSms = async (phoneOverride?: string, senderIdOverride?: string) => {
    const targetPhone = getDefaultSmsPhone(phoneOverride);
    const activeSenderId = (senderIdOverride !== undefined ? senderIdOverride : smsSenderId).trim();
    if (!targetPhone) {
      return {
        success: false,
        phone: '',
        smsText: '',
        referenceCode: '',
        error: 'No registered mobile phone configured.',
      };
    }
    try {
      const res = await fetch('/api/sms/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: targetPhone,
          senderId: activeSenderId || undefined,
        }),
      });
      const data = await safeParseApiJson(res);
      const sentOk = Boolean(res.ok && data?.sent);

      pushAlert(
        sentOk
          ? `Live Test SMS Sent to ${data.phone || targetPhone}`
          : `Live Test SMS Failed (${data.phone || targetPhone})`,
        data.smsText || data.error || data.detail || 'Live SMS dispatch attempted.',
        sentOk ? 'system' : 'security',
        undefined,
        undefined,
        activeCurrency,
        {
          smsText: data.smsText,
          referenceCode: data.referenceCode,
          senderTag: 'AFRICASTALKING · LIVE',
          smsSent: sentOk,
          smsProvider: data.provider,
          smsEnvironment: data.environment,
          smsMessageId: data.messageId,
          smsDeliveryStatus: data.deliveryStatus,
        }
      );

      return {
        success: sentOk,
        phone: data.phone || targetPhone,
        smsText: data.smsText || '',
        referenceCode: data.referenceCode || '',
        provider: data.provider,
        environment: data.environment,
        messageId: data.messageId,
        statusCode: data.statusCode,
        deliveryStatus: data.deliveryStatus,
        cost: data.cost,
        detail: data.detail,
        timestamp: data.timestamp,
        error: sentOk ? undefined : data.detail || data.error || 'Failed to send test live SMS.',
      };
    } catch (err) {
      return {
        success: false,
        phone: targetPhone,
        smsText: '',
        referenceCode: '',
        error: (err as Error).message || 'Network error reaching /api/sms/test.',
      };
    }
  };

  const lockBalance = () => {
    setIsBalanceUnlocked(false);
  };

  const unlockBalanceWithPin = async (
    pin: string,
    options?: { sendSms?: boolean; accountId?: string }
  ): Promise<{
    success: boolean;
    error?: string;
    referenceCode?: string;
    smsText?: string;
    smsSent?: boolean;
    smsProvider?: string;
    smsEnvironment?: 'sandbox' | 'production';
    messageId?: string;
  }> => {
    const expectedPin = (securityConfig.transactionPin || '1234').trim();
    const cleanedPin = pin.trim();

    if (!cleanedPin || cleanedPin !== expectedPin) {
      pushAlert(
        'Balance Inquiry Denied',
        'Invalid 4-digit Vault PIN entered during balance enquiry. Your account balances remain hidden.',
        'security',
        undefined,
        undefined,
        activeCurrency,
        {
          senderTag: 'APEX VAULT · SECURITY',
        }
      );
      return {
        success: false,
        error: 'Incorrect 4-digit Security PIN. Please check your PIN and try again.',
      };
    }

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const balRef = `BAL${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
    const totalBal = accounts.reduce((sum, a) => sum + a.balance, 0);
    const targetAcc = options?.accountId ? accounts.find((a) => a.id === options.accountId) : null;

    const breakdownText = targetAcc
      ? `${targetAcc.name} balance is ${fmtSmsMoney(targetAcc.balance, targetAcc.currency)} (Total Vault: ${fmtSmsMoney(totalBal, activeCurrency)})`
      : `Total Vault balance is ${fmtSmsMoney(totalBal, activeCurrency)} (${accounts
          .map((a) => `${a.name.split(' ')[0]}: ${fmtSmsMoney(a.balance, a.currency)}`)
          .join(', ')})`;

    const smsText = `${balRef} Confirmed. On ${eatTime}, your Kenyatta & Apex Vault ${breakdownText}. Transaction cost, ${activeCurrency} 0.00.`;

    setIsBalanceUnlocked(true);
    setLastBalanceCheckAt(nowIso);

    let smsSent = false;
    let smsProvider: string | undefined;
    let smsEnvironment: 'sandbox' | 'production' | undefined;
    let messageId: string | undefined;

    const smsPhone = (primaryMpesaPhone || securityConfig.registeredPhone || '').trim();
    if (options?.sendSms !== false && smsPhone) {
      try {
        const res = await fetch('/api/sms/confirm', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phoneNumber: smsPhone,
            referenceCode: balRef,
            amount: targetAcc ? targetAcc.balance : totalBal,
            currency: activeCurrency,
            message: smsText,
          }),
        });
        if (res.ok) {
          const data = await safeParseApiJson(res);
          smsSent = Boolean(data.sent);
          smsProvider = data.provider;
          smsEnvironment = data.environment;
          messageId = data.messageId;
        }
      } catch {
        // non-blocking SMS dispatch
      }
    }

    pushAlert(
      `Balance Verified: ${fmtSmsMoney(targetAcc ? targetAcc.balance : totalBal, activeCurrency)}`,
      smsText,
      'balance',
      undefined,
      targetAcc ? targetAcc.balance : totalBal,
      activeCurrency,
      {
        smsText,
        referenceCode: balRef,
        senderTag: 'MPESA · APEX VAULT SMS',
        smsSent,
        smsProvider,
        smsEnvironment,
        smsMessageId: messageId,
      }
    );

    return {
      success: true,
      referenceCode: balRef,
      smsText,
      smsSent,
      smsProvider,
      smsEnvironment,
      messageId,
    };
  };

  const executeDeposit = async ({
    accountId,
    channel,
    methodDetail,
    amount,
    notes,
    twoFactorMethod,
    customRefCode,
    checkoutRequestId,
    verifiedByDaraja,
    isSimulated,
  }: {
    accountId: string;
    channel: PaymentChannel;
    methodDetail: string;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
    customRefCode?: string;
    checkoutRequestId?: string;
    verifiedByDaraja?: boolean;
    isSimulated?: boolean;
  }): Promise<Transaction> => {
    const targetAccount = accounts.find((a) => a.id === accountId);
    if (!targetAccount) throw new Error('Target account not found');

    const feeQuote = calculateFee('deposit', channel, amount, targetAccount.currency);
    const newBalance = +(targetAccount.balance + feeQuote.netAmount).toFixed(2);
    let refCode = customRefCode || generateReferenceCode(channel);

    // Only dispatch STK push if no custom reference code was already generated by the interactive STK prompt
    let initiatedCheckoutId = checkoutRequestId;
    if (channel === 'mpesa' && !customRefCode && !checkoutRequestId) {
      try {
        const rawPhone = methodDetail.replace(/[^\d+]/g, '');
        const res = await fetch('/api/mpesa/stkpush', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phoneNumber: rawPhone || DEFAULT_REGISTERED_PHONE,
            amount,
            accountReference: 'ApexVault',
            transactionDesc: notes || 'ApexDeposit',
            transactionType: 'CustomerBuyGoodsOnline',
            partyB: '1878889',
          }),
        });
        if (res.ok) {
          const mpesaResult = await safeParseApiJson(res);
          if (mpesaResult.referenceCode) {
            refCode = mpesaResult.referenceCode;
          }
          if (mpesaResult.checkoutRequestId) {
            initiatedCheckoutId = mpesaResult.checkoutRequestId;
          }
        }
      } catch (err) {
        console.warn('M-Pesa API integration notice:', err);
      }
    }

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const formattedNet = fmtSmsMoney(feeQuote.netAmount, targetAccount.currency);
    const formattedFee = fmtSmsMoney(feeQuote.fee, targetAccount.currency);
    const formattedNewBal = fmtSmsMoney(newBalance, targetAccount.currency);
    const depositSmsText =
      channel === 'mpesa'
        ? `${refCode} Confirmed. You have received ${formattedNet} into ${targetAccount.name} from ${methodDetail} via Till 1878889 on ${eatTime}. New Vault balance is ${formattedNewBal}. Transaction cost, ${formattedFee}.`
        : `${refCode} Confirmed. ${formattedNet} deposited to ${targetAccount.name} via ${methodDetail} on ${eatTime}. New Vault balance is ${formattedNewBal}. Transaction cost, ${formattedFee}.`;

    // Verify actual transaction completion before sending production SMS (never send SMS for demo simulator credits or unverified pending STK)
    const shouldSendRealSms =
      !isSimulated && (channel !== 'mpesa' || Boolean(verifiedByDaraja));

    const smsPhone = getDefaultSmsPhone();
    const smsOutcome =
      shouldSendRealSms && smsPhone
        ? await dispatchRealTimeSms({
            phoneNumber: smsPhone,
            referenceCode: refCode,
            amount: feeQuote.netAmount,
            currency: targetAccount.currency,
            message: depositSmsText,
            type: 'deposit',
            checkoutRequestId: initiatedCheckoutId,
            transactionKey: initiatedCheckoutId
              ? `stk:${initiatedCheckoutId}`
              : `tx:deposit:${refCode}`,
            verified: true,
          })
        : null;

    const tx: Transaction = {
      id: 'TX-' + Date.now(),
      referenceCode: refCode,
      accountId: targetAccount.id,
      accountName: targetAccount.name,
      type: 'deposit',
      channel,
      channelDetails:
        channel === 'mpesa'
          ? `${methodDetail} · Till 1878889${isSimulated ? ' (Demo)' : ''}`
          : methodDetail,
      grossAmount: amount,
      fee: feeQuote.fee,
      netAmount: feeQuote.netAmount,
      currency: targetAccount.currency,
      timestamp: nowIso,
      status: 'completed',
      source: methodDetail,
      destination: `${targetAccount.name} (${targetAccount.accountNumber})`,
      notes: notes || `Direct deposit via ${channel.toUpperCase()}`,
      balanceAfter: newBalance,
      twoFactorMethod,
      twoFactorVerified: true,
      smsText: depositSmsText,
      mobileSmsSent: Boolean(smsOutcome?.sent),
      smsProvider: smsOutcome?.provider,
      smsEnvironment: smsOutcome?.environment,
      smsMessageId: smsOutcome?.messageId,
      smsDeliveryStatus: smsOutcome?.deliveryStatus,
      smsCost: smsOutcome?.cost,
      smsDeduplicated: smsOutcome?.deduplicated,
      settlementNotice: smsOutcome?.sent
        ? `Confirmation SMS sent via ${smsOutcome.provider || "Africa's Talking"} (${smsOutcome.environment || 'production'}) to ${smsOutcome.phone}${smsOutcome.messageId ? ` · ID: ${smsOutcome.messageId}` : ''}.`
        : isSimulated
        ? 'Demo ledger credit recorded — live SMS is only dispatched for verified real transactions.'
        : undefined,
    };

    // Update account balances
    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === targetAccount.id
          ? {
              ...acc,
              balance: newBalance,
              availableBalance: newBalance,
            }
          : acc
      )
    );

    // Append to transactions ledger
    setTransactions((prev) => [tx, ...prev]);

    // Push realistic SMS-style notification alert
    pushAlert(
      `Deposit Confirmed: +${formattedNet}`,
      depositSmsText,
      'deposit',
      tx.id,
      feeQuote.netAmount,
      targetAccount.currency,
      {
        smsText: depositSmsText,
        referenceCode: refCode,
        senderTag: channel === 'mpesa' ? 'MPESA · TILL 1878889' : 'APEX VAULT · DEPOSIT',
        smsSent: Boolean(smsOutcome?.sent),
        smsProvider: smsOutcome?.provider,
        smsEnvironment: smsOutcome?.environment,
        smsMessageId: smsOutcome?.messageId,
        smsDeliveryStatus: smsOutcome?.deliveryStatus,
      }
    );

    return tx;
  };

  const executeWithdrawal = async ({
    accountId,
    channel,
    destinationDetail,
    mpesaPhone,
    b2cOptions,
    simulateOnly,
    amount,
    notes,
    twoFactorMethod,
    customRefCode,
  }: {
    accountId: string;
    channel: PaymentChannel;
    destinationDetail: string;
    mpesaPhone?: string;
    b2cOptions?: {
      customB2cShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customCommandId?: 'BusinessPayment' | 'SalaryPayment' | 'PromotionPayment';
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    simulateOnly?: boolean;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
    customRefCode?: string;
  }): Promise<Transaction> => {
    const sourceAccount = accounts.find((a) => a.id === accountId);
    if (!sourceAccount) throw new Error('Source account not found');

    if (sourceAccount.balance < amount) {
      throw new Error(`Insufficient funds. Available balance is ${sourceAccount.currency} ${sourceAccount.balance.toFixed(2)}.`);
    }

    const feeQuote = calculateFee('withdrawal', channel, amount, sourceAccount.currency);
    const newBalance = +(sourceAccount.balance - amount).toFixed(2);
    const cleanedCustomRef = customRefCode
      ? customRefCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
      : '';
    let refCode = cleanedCustomRef || generateReferenceCode(channel);
    let activeShortcode = b2cOptions?.customB2cShortcode || '1411049';
    let b2cStatusMessage = '';
    let b2cOriginatorId = '';

    if (channel === 'mpesa') {
      const targetPhone = (mpesaPhone || destinationDetail).trim();
      const res = await fetch('/api/mpesa/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: targetPhone,
          amount: feeQuote.netAmount,
          remarks: notes || 'Apex Vault Withdrawal',
          simulateOnly: Boolean(simulateOnly),
          ...b2cOptions,
        }),
      });
      const mpesaResult = await safeParseApiJson(res);
      if (!res.ok || (!mpesaResult.darajaApiExecuted && !mpesaResult.simulated)) {
        throw new Error(
          mpesaResult.error ||
            'Safaricom M-Pesa B2C payout could not be completed. No funds were deducted.'
        );
      }
      if (mpesaResult.referenceCode) {
        refCode = mpesaResult.referenceCode;
      }
      if (mpesaResult.shortCode) {
        activeShortcode = mpesaResult.shortCode;
      }
      if (mpesaResult.originatorConversationId) {
        b2cOriginatorId = String(mpesaResult.originatorConversationId);
      }
      if (mpesaResult.message) {
        b2cStatusMessage = mpesaResult.message;
      }
    }

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const formattedAmount = fmtSmsMoney(amount, sourceAccount.currency);
    const formattedNetDisbursed = fmtSmsMoney(feeQuote.netAmount, sourceAccount.currency);
    const formattedFee = fmtSmsMoney(feeQuote.fee, sourceAccount.currency);
    const formattedNewBal = fmtSmsMoney(newBalance, sourceAccount.currency);
    const withdrawSmsText = `${refCode} Confirmed. ${formattedNetDisbursed} withdrawn from ${sourceAccount.name} to ${destinationDetail}${
      channel === 'mpesa' ? ` via Short Code ${activeShortcode}` : ''
    } on ${eatTime}. New Vault balance is ${formattedNewBal}. Transaction cost, ${formattedFee}.`;

    // Only send real SMS to registered phone for actual verified withdrawals (never for demo-only simulations)
    const smsTarget = getDefaultSmsPhone();
    const shouldSendWithdrawSms = !simulateOnly && Boolean(smsTarget);
    const smsOutcome = shouldSendWithdrawSms
      ? await dispatchRealTimeSms({
          phoneNumber: smsTarget,
          referenceCode: refCode,
          amount: feeQuote.netAmount,
          currency: sourceAccount.currency,
          message: withdrawSmsText,
          type: 'withdrawal',
          transactionKey: b2cOriginatorId ? `b2c:${b2cOriginatorId}` : `tx:withdrawal:${refCode}`,
          verified: true,
        })
      : null;

    const tx: Transaction = {
      id: 'TX-' + Date.now(),
      referenceCode: refCode,
      accountId: sourceAccount.id,
      accountName: sourceAccount.name,
      type: 'withdrawal',
      channel,
      channelDetails:
        channel === 'mpesa'
          ? `${destinationDetail} · B2C Shortcode ${activeShortcode}${simulateOnly ? ' (Demo)' : ''}`
          : destinationDetail,
      grossAmount: amount,
      fee: feeQuote.fee,
      netAmount: feeQuote.netAmount,
      currency: sourceAccount.currency,
      timestamp: nowIso,
      status: 'completed',
      source: `${sourceAccount.name} (${sourceAccount.accountNumber})`,
      destination: destinationDetail,
      notes: notes || `Funds withdrawal to ${destinationDetail}`,
      balanceAfter: newBalance,
      twoFactorMethod,
      twoFactorVerified: true,
      smsText: withdrawSmsText,
      mobileSmsSent: Boolean(smsOutcome?.sent),
      smsProvider: smsOutcome?.provider,
      smsEnvironment: smsOutcome?.environment,
      smsMessageId: smsOutcome?.messageId,
      smsDeliveryStatus: smsOutcome?.deliveryStatus,
      smsCost: smsOutcome?.cost,
      smsDeduplicated: smsOutcome?.deduplicated,
      settlementNotice:
        b2cStatusMessage ||
        (smsOutcome?.sent
          ? `Confirmation SMS sent via ${smsOutcome.provider || "Africa's Talking"} (${smsOutcome.environment || 'production'}) to ${smsOutcome.phone}${smsOutcome.messageId ? ` · ID: ${smsOutcome.messageId}` : ''}.`
          : undefined),
    };

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === sourceAccount.id
          ? {
              ...acc,
              balance: newBalance,
              availableBalance: newBalance,
            }
          : acc
      )
    );

    setTransactions((prev) => [tx, ...prev]);

    pushAlert(
      simulateOnly
        ? `Demo Withdrawal Confirmed: -${formattedAmount}`
        : `Withdrawal Confirmed: -${formattedAmount}`,
      withdrawSmsText,
      'withdrawal',
      tx.id,
      amount,
      sourceAccount.currency,
      {
        smsText: withdrawSmsText,
        referenceCode: refCode,
        senderTag: channel === 'mpesa' ? `MPESA · B2C ${activeShortcode}` : 'APEX VAULT · PAYOUT',
        smsSent: Boolean(smsOutcome?.sent),
        smsProvider: smsOutcome?.provider,
        smsEnvironment: smsOutcome?.environment,
        smsMessageId: smsOutcome?.messageId,
        smsDeliveryStatus: smsOutcome?.deliveryStatus,
      }
    );

    return tx;
  };

  const executeTransfer = async ({
    sourceAccountId,
    targetAccountId,
    amount,
    notes,
    twoFactorMethod,
  }: {
    sourceAccountId: string;
    targetAccountId: string;
    amount: number;
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }): Promise<Transaction> => {
    const source = accounts.find((a) => a.id === sourceAccountId);
    const target = accounts.find((a) => a.id === targetAccountId);
    if (!source || !target) throw new Error('Accounts not found');
    if (source.balance < amount) throw new Error(`Insufficient funds in ${source.name}`);

    const newSourceBalance = +(source.balance - amount).toFixed(2);
    const newTargetBalance = +(target.balance + amount).toFixed(2);
    const refCode = generateReferenceCode('internal');

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const formattedAmt = fmtSmsMoney(amount, source.currency);
    const internalSmsText = `${refCode} Confirmed. ${formattedAmt} transferred from ${source.name} to ${target.name} on ${eatTime}. New ${source.name} balance is ${fmtSmsMoney(newSourceBalance, source.currency)}. Transaction cost, ${source.currency} 0.00.`;

    const smsPhone = getDefaultSmsPhone();
    const smsOutcome = smsPhone
      ? await dispatchRealTimeSms({
          phoneNumber: smsPhone,
          referenceCode: refCode,
          amount,
          currency: source.currency,
          message: internalSmsText,
          type: 'transfer',
          transactionKey: `tx:internal:${refCode}`,
          verified: true,
        })
      : null;

    const tx: Transaction = {
      id: 'TX-' + Date.now(),
      referenceCode: refCode,
      accountId: source.id,
      accountName: source.name,
      type: 'transfer',
      channel: 'internal',
      channelDetails: `Transfer to ${target.name}`,
      grossAmount: amount,
      fee: 0,
      netAmount: amount,
      currency: source.currency,
      timestamp: nowIso,
      status: 'completed',
      source: `${source.name} (${source.accountNumber})`,
      destination: `${target.name} (${target.accountNumber})`,
      notes: notes || `Internal account transfer`,
      balanceAfter: newSourceBalance,
      twoFactorMethod,
      twoFactorVerified: true,
      smsText: internalSmsText,
      mobileSmsSent: Boolean(smsOutcome?.sent),
      smsProvider: smsOutcome?.provider,
      smsEnvironment: smsOutcome?.environment,
      smsMessageId: smsOutcome?.messageId,
      smsDeliveryStatus: smsOutcome?.deliveryStatus,
      smsCost: smsOutcome?.cost,
      smsDeduplicated: smsOutcome?.deduplicated,
      settlementNotice: smsOutcome?.sent
        ? `Confirmation SMS sent via ${smsOutcome.provider || "Africa's Talking"} (${smsOutcome.environment || 'production'}) to ${smsOutcome.phone}${smsOutcome.messageId ? ` · ID: ${smsOutcome.messageId}` : ''}.`
        : undefined,
    };

    setAccounts((prev) =>
      prev.map((acc) => {
        if (acc.id === source.id) {
          return { ...acc, balance: newSourceBalance, availableBalance: newSourceBalance };
        }
        if (acc.id === target.id) {
          return { ...acc, balance: newTargetBalance, availableBalance: newTargetBalance };
        }
        return acc;
      })
    );

    setTransactions((prev) => [tx, ...prev]);

    pushAlert(
      `Vault Transfer Confirmed: ${formattedAmt}`,
      internalSmsText,
      'transfer',
      tx.id,
      amount,
      source.currency,
      {
        smsText: internalSmsText,
        referenceCode: refCode,
        senderTag: 'APEX VAULT · INTERNAL',
        smsSent: Boolean(smsOutcome?.sent),
        smsProvider: smsOutcome?.provider,
        smsEnvironment: smsOutcome?.environment,
        smsMessageId: smsOutcome?.messageId,
        smsDeliveryStatus: smsOutcome?.deliveryStatus,
      }
    );

    return tx;
  };

  const executeBankTransfer = async ({
    sourceAccountId,
    bankName = 'Equity Bank Kenya',
    bankPaybill = '247247',
    accountNumber = '0610179711553',
    routingCode = 'EQBLKENA',
    accountHolder = 'Nancy Kenedy',
    amount,
    mobileTransactionCode,
    syncLatestMobileRecord = true,
    notifyPhone,
    executeLiveSettlement = false,
    b2bOptions,
    notes,
    twoFactorMethod,
  }: {
    sourceAccountId: string;
    bankName?: string;
    bankPaybill?: string;
    accountNumber?: string;
    routingCode?: string;
    accountHolder?: string;
    amount: number;
    mobileTransactionCode?: string;
    syncLatestMobileRecord?: boolean;
    notifyPhone?: string;
    executeLiveSettlement?: boolean;
    b2bOptions?: {
      customB2bShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }): Promise<Transaction> => {
    const source = accounts.find((a) => a.id === sourceAccountId);
    if (!source) throw new Error('Source vault account not found');
    if (source.balance < amount) {
      throw new Error(
        `Insufficient funds in ${source.name}. Available: ${source.currency} ${source.balance.toFixed(2)}`
      );
    }

    const cleanBankName = bankName.trim() || 'Equity Bank Kenya';
    const cleanAccountNumber = accountNumber.trim() || '0610179711553';
    const cleanPaybill = bankPaybill.trim() || '247247';
    const latestMobileTx = transactions.find(
      (t) => t.channel === 'mpesa' && Boolean(t.referenceCode)
    );

    const sanitizedMobileCode = mobileTransactionCode
      ? mobileTransactionCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
      : '';

    // Synchronize automatically with latest mobile M-Pesa record when no manual code was supplied
    const codeToSend = sanitizedMobileCode || latestMobileTx?.referenceCode || '';
    const phoneForSms = (notifyPhone || primaryMpesaPhone || securityConfig.registeredPhone || '').trim();

    const res = await fetch('/api/bank/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceAccountName: `Kenyatta & Apex Vault · ${source.name}`,
        bankName: cleanBankName,
        bankPaybill: cleanPaybill,
        accountNumber: cleanAccountNumber,
        routingCode,
        accountHolder,
        amount,
        currency: source.currency,
        mobileTransactionCode: codeToSend || undefined,
        notifyPhone: phoneForSms || undefined,
        executeLiveSettlement,
        notes: notes?.trim() || undefined,
        ...(executeLiveSettlement && b2bOptions ? b2bOptions : {}),
      }),
    });

    const apiData = await safeParseApiJson(res);
    if (!res.ok || !apiData.success) {
      throw new Error(apiData.error || 'Bank transfer could not be completed. No funds were deducted.');
    }

    const refCode: string = apiData.referenceCode || codeToSend || generateReferenceCode('bank');
    const newSourceBalance = +(source.balance - amount).toFixed(2);
    const txId = 'TX-' + Date.now();
    const settlementMode: 'daraja_b2b' | 'ledger_only' =
      apiData.liveSettlementExecuted ? 'daraja_b2b' : 'ledger_only';
    const mobileSmsSent = Boolean(apiData.mobileSmsSent);
    const settlementNotice: string =
      apiData.settlementNotice ||
      (settlementMode === 'daraja_b2b'
        ? `Live Safaricom B2B Paybill ${cleanPaybill} transfer submitted to ${cleanBankName} (${cleanAccountNumber}).`
        : `Recorded on Vault Ledger only (No live Daraja B2B/SMS credentials configured).`);

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const formattedAmt = fmtSmsMoney(amount, source.currency);
    const formattedBal = fmtSmsMoney(newSourceBalance, source.currency);
    const bankSmsText =
      apiData.smsText ||
      `${refCode} Confirmed. ${formattedAmt} sent to ${cleanBankName} A/C ${cleanAccountNumber} (${accountHolder}) via Paybill ${cleanPaybill} on ${eatTime}. New Vault balance is ${formattedBal}. Transaction cost, ${source.currency} 0.00.`;

    const tx: Transaction = {
      id: txId,
      referenceCode: refCode,
      mobileTransactionCode: refCode,
      linkedTransactionId: latestMobileTx?.id,
      settlementMode,
      mobileSmsSent,
      settlementNotice,
      smsText: bankSmsText,
      smsProvider: apiData.smsProvider,
      smsEnvironment: apiData.smsEnvironment,
      smsMessageId: apiData.smsMessageId,
      smsDeliveryStatus: apiData.smsDeliveryStatus,
      smsCost: apiData.smsCost,
      accountId: source.id,
      accountName: source.name,
      type: 'transfer',
      channel: 'bank',
      channelDetails: `${cleanBankName} · Acc ${cleanAccountNumber}`,
      grossAmount: amount,
      fee: 0,
      netAmount: amount,
      currency: source.currency,
      timestamp: nowIso,
      status: 'completed',
      source: `Kenyatta & Apex Vault · ${source.name} (${source.accountNumber})`,
      destination: `${cleanBankName} (Acc: ${cleanAccountNumber})`,
      notes: notes?.trim() || `Vault-to-Bank Transfer to ${cleanBankName} ${cleanAccountNumber}`,
      balanceAfter: newSourceBalance,
      twoFactorMethod,
      twoFactorVerified: true,
    };

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === source.id
          ? { ...acc, balance: newSourceBalance, availableBalance: newSourceBalance }
          : acc
      )
    );

    setTransactions((prev) => {
      const updatedPrev =
        syncLatestMobileRecord && latestMobileTx
          ? prev.map((existing) =>
              existing.id === latestMobileTx.id
                ? {
                    ...existing,
                    referenceCode: sanitizedMobileCode ? refCode : existing.referenceCode,
                    mobileTransactionCode: refCode,
                    linkedTransactionId: txId,
                  }
                : existing
            )
          : prev;
      return [tx, ...updatedPrev];
    });

    pushAlert(
      settlementMode === 'daraja_b2b'
        ? `Live B2B Bank Transfer Confirmed: ${formattedAmt}`
        : `Bank Transfer Confirmed: ${formattedAmt}`,
      bankSmsText,
      'transfer',
      tx.id,
      amount,
      source.currency,
      {
        smsText: bankSmsText,
        referenceCode: refCode,
        senderTag: `EQUITY · PAYBILL ${cleanPaybill}`,
        smsSent: mobileSmsSent,
        smsProvider: apiData.smsProvider,
        smsEnvironment: apiData.smsEnvironment,
        smsMessageId: apiData.smsMessageId,
        smsDeliveryStatus: apiData.smsDeliveryStatus,
      }
    );

    return tx;
  };

  const executeTillTransfer = async ({
    sourceAccountId,
    operationType = 'transfer',
    tillNumber = '1878889',
    storeNumber = '1411049',
    tillName = 'Kenyatta & Apex Merchant Till',
    amount,
    mobileTransactionCode,
    syncLatestMobileRecord = true,
    notifyPhone,
    executeLiveSettlement = false,
    b2bOptions,
    notes,
    twoFactorMethod,
  }: {
    sourceAccountId: string;
    operationType?: 'transfer' | 'withdrawal';
    tillNumber?: string;
    storeNumber?: string;
    tillName?: string;
    amount: number;
    mobileTransactionCode?: string;
    syncLatestMobileRecord?: boolean;
    notifyPhone?: string;
    executeLiveSettlement?: boolean;
    b2bOptions?: {
      customB2bShortcode?: string;
      customInitiatorName?: string;
      customSecurityCredential?: string;
      customInitiatorPassword?: string;
      customCertPem?: string;
      customConsumerKey?: string;
      customConsumerSecret?: string;
      customEnv?: 'production' | 'sandbox';
    };
    notes?: string;
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }): Promise<Transaction> => {
    const source = accounts.find((a) => a.id === sourceAccountId);
    if (!source) throw new Error('Source vault account not found');
    if (source.balance < amount) {
      throw new Error(
        `Insufficient funds in ${source.name}. Available: ${source.currency} ${source.balance.toFixed(2)}`
      );
    }

    const cleanTill = tillNumber.replace(/\D/g, '').trim() || '1878889';
    const cleanStore = storeNumber.replace(/\D/g, '').trim() || '1411049';
    const cleanTillName = tillName.trim() || 'Kenyatta & Apex Merchant Till';

    const latestMobileTx = transactions.find(
      (t) => t.channel === 'mpesa' && Boolean(t.referenceCode)
    );
    const sanitizedMobileCode = mobileTransactionCode
      ? mobileTransactionCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
      : '';
    const codeToSend = sanitizedMobileCode || latestMobileTx?.referenceCode || '';
    const phoneForSms = (notifyPhone || primaryMpesaPhone || securityConfig.registeredPhone || '').trim();

    const res = await fetch('/api/till/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceAccountName: `Kenyatta & Apex Vault · ${source.name}`,
        operationType,
        tillNumber: cleanTill,
        storeNumber: cleanStore,
        tillName: cleanTillName,
        amount,
        currency: source.currency,
        mobileTransactionCode: codeToSend || undefined,
        notifyPhone: phoneForSms || undefined,
        executeLiveSettlement,
        notes: notes?.trim() || undefined,
        ...(executeLiveSettlement && b2bOptions ? b2bOptions : {}),
      }),
    });

    const apiData = await safeParseApiJson(res);
    if (!res.ok || !apiData.success) {
      throw new Error(
        apiData.error ||
          `Till ${cleanTill} (Store ${cleanStore}) ${operationType} could not be completed. No funds were deducted.`
      );
    }

    const refCode: string = apiData.referenceCode || codeToSend || generateReferenceCode('till');
    const newSourceBalance = +(source.balance - amount).toFixed(2);
    const txId = 'TX-' + Date.now();
    const settlementMode: 'daraja_b2b' | 'ledger_only' =
      apiData.liveSettlementExecuted ? 'daraja_b2b' : 'ledger_only';
    const mobileSmsSent = Boolean(apiData.mobileSmsSent);
    const settlementNotice: string =
      apiData.settlementNotice ||
      `Processed ${operationType} to M-Pesa Till ${cleanTill} (Store ${cleanStore}) with code ${refCode}.`;

    const nowIso = new Date().toISOString();
    const eatTime = formatKenyaSmsTimestamp(nowIso);
    const formattedAmt = fmtSmsMoney(amount, source.currency);
    const formattedBal = fmtSmsMoney(newSourceBalance, source.currency);
    const tillAction = operationType === 'withdrawal' ? 'withdrawn to' : 'paid to';
    const tillSmsText =
      apiData.smsText ||
      `${refCode} Confirmed. ${formattedAmt} ${tillAction} ${cleanTillName} Till ${cleanTill} (Store ${cleanStore}) on ${eatTime}. New Vault balance is ${formattedBal}. Transaction cost, ${source.currency} 0.00.`;

    const tx: Transaction = {
      id: txId,
      referenceCode: refCode,
      mobileTransactionCode: refCode,
      linkedTransactionId: latestMobileTx?.id,
      settlementMode,
      mobileSmsSent,
      settlementNotice,
      tillNumber: cleanTill,
      storeNumber: cleanStore,
      smsText: tillSmsText,
      smsProvider: apiData.smsProvider,
      smsEnvironment: apiData.smsEnvironment,
      smsMessageId: apiData.smsMessageId,
      smsDeliveryStatus: apiData.smsDeliveryStatus,
      smsCost: apiData.smsCost,
      accountId: source.id,
      accountName: source.name,
      type: operationType,
      channel: 'till',
      channelDetails: `Till ${cleanTill} · Store ${cleanStore}`,
      grossAmount: amount,
      fee: 0,
      netAmount: amount,
      currency: source.currency,
      timestamp: nowIso,
      status: 'completed',
      source: `Kenyatta & Apex Vault · ${source.name} (${source.accountNumber})`,
      destination: `M-Pesa Till ${cleanTill} (Store ${cleanStore})`,
      notes:
        notes?.trim() ||
        `Vault ${operationType} to M-Pesa Till ${cleanTill} (Store ${cleanStore})`,
      balanceAfter: newSourceBalance,
      twoFactorMethod,
      twoFactorVerified: true,
    };

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === source.id
          ? { ...acc, balance: newSourceBalance, availableBalance: newSourceBalance }
          : acc
      )
    );

    setTransactions((prev) => {
      const updatedPrev =
        syncLatestMobileRecord && latestMobileTx
          ? prev.map((existing) =>
              existing.id === latestMobileTx.id
                ? {
                    ...existing,
                    referenceCode: sanitizedMobileCode ? refCode : existing.referenceCode,
                    mobileTransactionCode: refCode,
                    linkedTransactionId: txId,
                  }
                : existing
            )
          : prev;
      return [tx, ...updatedPrev];
    });

    const verbTitle =
      operationType === 'withdrawal'
        ? settlementMode === 'daraja_b2b'
          ? 'Live Till Withdrawal Confirmed'
          : 'Till Withdrawal Confirmed'
        : settlementMode === 'daraja_b2b'
        ? 'Live Till Transfer Confirmed'
        : 'Till Payment Confirmed';

    pushAlert(
      `${verbTitle}: ${formattedAmt}`,
      tillSmsText,
      operationType,
      tx.id,
      amount,
      source.currency,
      {
        smsText: tillSmsText,
        referenceCode: refCode,
        senderTag: `MPESA · TILL ${cleanTill}`,
        smsSent: mobileSmsSent,
        smsProvider: apiData.smsProvider,
        smsEnvironment: apiData.smsEnvironment,
        smsMessageId: apiData.smsMessageId,
        smsDeliveryStatus: apiData.smsDeliveryStatus,
      }
    );

    return tx;
  };

  const executePayPalTransfer = async ({
    sourceAccountId,
    recipientEmail,
    amount,
    payoutCurrency = 'USD',
    notes,
    notifyPhone,
    paypalOptions,
    twoFactorMethod,
  }: {
    sourceAccountId: string;
    recipientEmail: string;
    amount: number;
    payoutCurrency?: 'USD' | 'EUR' | 'GBP';
    notes?: string;
    notifyPhone?: string;
    paypalOptions?: {
      customClientId?: string;
      customClientSecret?: string;
      customEnv?: 'live' | 'sandbox';
    };
    twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  }): Promise<Transaction> => {
    const source = accounts.find((a) => a.id === sourceAccountId);
    if (!source) throw new Error('Source vault account not found');
    if (source.balance < amount) {
      throw new Error(
        `Insufficient funds in ${source.name}. Available: ${source.currency} ${source.balance.toFixed(2)}`
      );
    }

    const cleanEmail = recipientEmail.trim().toLowerCase();
    const phoneForSms = (notifyPhone || primaryMpesaPhone || securityConfig.registeredPhone || '').trim();

    const res = await fetch('/api/paypal/payout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientEmail: cleanEmail,
        amountKes: amount,
        sourceCurrency: source.currency,
        payoutCurrency,
        sourceAccountName: `Kenyatta & Apex Vault · ${source.name}`,
        notes: notes?.trim() || undefined,
        notifyPhone: phoneForSms || undefined,
        ...(paypalOptions || {}),
      }),
    });

    const apiData = await safeParseApiJson(res);
    if (!res.ok || !apiData.success) {
      throw new Error(
        apiData.error || 'PayPal payout could not be completed. No funds were deducted.'
      );
    }

    const refCode: string = apiData.referenceCode || generateReferenceCode('wallet');
    const newSourceBalance = +(source.balance - amount).toFixed(2);
    const txId = 'TX-' + Date.now();
    const nowIso = new Date().toISOString();
    const settledStr = `${apiData.payoutCurrency || payoutCurrency} ${Number(apiData.payoutAmount || 0).toFixed(2)}`;

    const tx: Transaction = {
      id: txId,
      referenceCode: refCode,
      settlementMode: 'paypal_payout',
      paypalBatchId: apiData.payoutBatchId,
      paypalItemId: apiData.payoutItemId,
      paypalTransactionId: apiData.paypalTransactionId,
      paypalPayoutStatus: apiData.itemStatus || apiData.batchStatus,
      paypalCurrency: apiData.payoutCurrency || payoutCurrency,
      paypalAmount: Number(apiData.payoutAmount || 0),
      mobileSmsSent: Boolean(apiData.mobileSmsSent),
      settlementNotice:
        apiData.message ||
        `PayPal ${apiData.environment === 'sandbox' ? 'Sandbox' : 'Live'} Payout (${apiData.itemStatus || 'PENDING'}): ${settledStr} to ${cleanEmail} · Batch ${apiData.payoutBatchId}`,
      smsText: apiData.smsText,
      smsProvider: apiData.smsProvider,
      smsEnvironment: apiData.smsEnvironment,
      smsMessageId: apiData.smsMessageId,
      smsDeliveryStatus: apiData.smsDeliveryStatus,
      smsCost: apiData.smsCost,
      accountId: source.id,
      accountName: source.name,
      type: 'transfer',
      channel: 'wallet',
      channelDetails: `PayPal (${cleanEmail}) · ${settledStr} · Batch ${apiData.payoutBatchId}`,
      grossAmount: amount,
      fee: 0,
      netAmount: amount,
      currency: source.currency,
      timestamp: nowIso,
      status: apiData.itemStatus === 'SUCCESS' ? 'completed' : 'pending',
      source: `Kenyatta & Apex Vault · ${source.name} (${source.accountNumber})`,
      destination: `PayPal (${cleanEmail})`,
      notes: notes?.trim() || `PayPal Payout (${settledStr}) to ${cleanEmail}`,
      balanceAfter: newSourceBalance,
      twoFactorMethod,
      twoFactorVerified: true,
    };

    setAccounts((prev) =>
      prev.map((acc) =>
        acc.id === source.id
          ? { ...acc, balance: newSourceBalance, availableBalance: newSourceBalance }
          : acc
      )
    );

    setTransactions((prev) => [tx, ...prev]);

    pushAlert(
      `PayPal Transfer ${apiData.itemStatus === 'SUCCESS' ? 'Confirmed' : 'Submitted'}: ${settledStr}`,
      apiData.smsText || apiData.message || `Sent ${settledStr} to PayPal ${cleanEmail}.`,
      'transfer',
      tx.id,
      amount,
      source.currency,
      {
        smsText: apiData.smsText,
        referenceCode: refCode,
        senderTag: `PAYPAL · ${(apiData.environment || 'live').toUpperCase()}`,
        smsSent: Boolean(apiData.mobileSmsSent),
        smsProvider: apiData.smsProvider,
        smsEnvironment: apiData.smsEnvironment,
        smsMessageId: apiData.smsMessageId,
        smsDeliveryStatus: apiData.smsDeliveryStatus,
      }
    );

    return tx;
  };

  const updateTransactionReference = (txId: string, newReferenceCode: string) => {
    const cleaned = newReferenceCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!cleaned) return;
    setTransactions((prev) => {
      const target = prev.find((t) => t.id === txId);
      const linkedId = target?.linkedTransactionId;
      return prev.map((tx) => {
        if (
          tx.id === txId ||
          (linkedId && tx.id === linkedId) ||
          tx.linkedTransactionId === txId
        ) {
          return { ...tx, referenceCode: cleaned, mobileTransactionCode: cleaned };
        }
        return tx;
      });
    });
    pushAlert(
      'Transaction Codes Synchronized',
      `Synchronized mobile & bank transaction records with code: ${cleaned}.`,
      'system',
      txId
    );
  };

  const addMpesaNumber = (phone: string, label: string) => {
    const newItem: RegisteredMpesa = {
      id: 'mp-' + Date.now(),
      phoneNumber: phone,
      label: label || 'Safaricom Line',
      isDefault: registeredMpesa.length === 0,
      verified: true,
    };
    setRegisteredMpesa((prev) => [...prev, newItem]);
    pushAlert('M-Pesa Number Linked', `Registered Safaricom M-Pesa line ${phone} verified for instant transactions.`, 'security');
  };

  const removeMpesaNumber = (id: string) => {
    setRegisteredMpesa((prev) => prev.filter((item) => item.id !== id));
  };

  const addBankAccount = (bankName: string, accountNumber: string, routingCode: string, accountHolder: string) => {
    const newItem: RegisteredBank = {
      id: 'bk-' + Date.now(),
      bankName,
      accountNumber,
      routingCode: routingCode || 'KENACH',
      accountHolder: accountHolder || 'Nancy Kenedy',
      isDefault: registeredBanks.length === 0,
    };
    setRegisteredBanks((prev) => [...prev, newItem]);
    pushAlert('Bank Account Linked', `${bankName} ending in ${accountNumber.slice(-4)} is now linked for deposits & withdrawals.`, 'security');
  };

  const removeBankAccount = (id: string) => {
    setRegisteredBanks((prev) => prev.filter((item) => item.id !== id));
  };

  const addCard = (cardData: Omit<RegisteredCard, 'id' | 'isDefault'>) => {
    const newItem: RegisteredCard = {
      ...cardData,
      id: 'cd-' + Date.now(),
      isDefault: registeredCards.length === 0,
    };
    setRegisteredCards((prev) => [...prev, newItem]);
    pushAlert('Card Added', `${cardData.brand.toUpperCase()} card ending in ${cardData.last4} saved securely.`, 'security');
  };

  const removeCard = (id: string) => {
    setRegisteredCards((prev) => prev.filter((item) => item.id !== id));
  };

  const addWallet = (provider: RegisteredWallet['provider'], emailOrId: string) => {
    const newItem: RegisteredWallet = {
      id: 'wl-' + Date.now(),
      provider,
      emailOrId,
      isDefault: registeredWallets.length === 0,
    };
    setRegisteredWallets((prev) => [...prev, newItem]);
    pushAlert('Digital Wallet Connected', `${provider} account ${emailOrId} is ready.`, 'security');
  };

  const removeWallet = (id: string) => {
    setRegisteredWallets((prev) => prev.filter((item) => item.id !== id));
  };

  const updateSecurityConfig = (partial: Partial<SecurityConfig>) => {
    setSecurityConfig((prev) => {
      const updated = { ...prev, ...partial };
      return updated;
    });
    pushAlert('Security Settings Updated', 'Two-factor authentication and alert preferences have been refreshed.', 'security');
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const dismissNotificationToast = (id: string) => {
    setActiveToast((current) => (current?.id === id ? null : current));
  };

  const setPrimaryMpesaPhone = (phone: string, label = 'Primary Safaricom Handset') => {
    const cleanPhone = phone.trim();
    if (!cleanPhone) return;
    setPrimaryMpesaPhoneState(cleanPhone);
    saveToStorage('primary_mpesa_phone', cleanPhone);

    setRegisteredMpesa((prev) => {
      const existsIndex = prev.findIndex(
        (m) => m.phoneNumber.replace(/\s+/g, '') === cleanPhone.replace(/\s+/g, '')
      );
      if (existsIndex >= 0) {
        return prev.map((m, idx) => ({
          ...m,
          isDefault: idx === existsIndex,
        }));
      }
      const newEntry: RegisteredMpesa = {
        id: 'mp-' + Date.now(),
        phoneNumber: cleanPhone,
        label,
        isDefault: true,
        verified: true,
      };
      return [newEntry, ...prev.map((m) => ({ ...m, isDefault: false }))];
    });

    setSecurityConfig((prev) => ({
      ...prev,
      registeredPhone: cleanPhone,
    }));

    pushAlert(
      'Registered Phone Active',
      `Safaricom line ${cleanPhone} is now registered to receive all Lipa Na M-Pesa STK Push prompts directly to your handset.`,
      'security'
    );
  };

  const resetAllBalancesToZero = () => {
    isResettingRef.current = true;
    setAccounts((prev) =>
      prev.map((acc) => ({
        ...acc,
        balance: 0.0,
        availableBalance: 0.0,
      }))
    );
    setTransactions([]);
    pushAlert(
      'Balances Reset to Zero',
      'All registered accounts have been reset to zero (0.00) and synchronized with the server.',
      'system'
    );
  };

  return (
    <BankingContext.Provider
      value={{
        accounts,
        transactions,
        notifications,
        registeredMpesa,
        registeredBanks,
        registeredCards,
        registeredWallets,
        securityConfig,
        primaryMpesaPhone,
        setPrimaryMpesaPhone,
        activeCurrency,
        setActiveCurrency,
        isBalanceUnlocked,
        lastBalanceCheckAt,
        unlockBalanceWithPin,
        lockBalance,
        smsSenderId,
        setSmsSenderId,
        sendPushSmsToDefaultNumber,
        sendTestLiveSms,
        executeDeposit,
        executeWithdrawal,
        executeTransfer,
        executeBankTransfer,
        executeTillTransfer,
        executePayPalTransfer,
        updateTransactionReference,
        addMpesaNumber,
        removeMpesaNumber,
        addBankAccount,
        removeBankAccount,
        addCard,
        removeCard,
        addWallet,
        removeWallet,
        updateSecurityConfig,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        dismissNotificationToast,
        activeToast,
        resetAllBalancesToZero,
        serverSyncStatus,
        serverSyncedAt,
        serverTotalBalance,
        syncWithServerNow,
      }}
    >
      {children}
    </BankingContext.Provider>
  );
};

export const useBanking = () => {
  const context = useContext(BankingContext);
  if (!context) {
    throw new Error('useBanking must be used within a BankingProvider');
  }
  return context;
};
