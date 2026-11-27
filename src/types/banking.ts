export type Currency = 'KES' | 'USD';

export type AccountType = 'checking' | 'savings' | 'vault';

export interface BankAccount {
  id: string;
  name: string;
  type: AccountType;
  accountNumber: string;
  currency: Currency;
  balance: number;
  availableBalance: number;
  status: 'active' | 'frozen';
  description: string;
}

export type PaymentChannel = 'mpesa' | 'till' | 'bank' | 'card' | 'wallet' | 'internal';

export interface RegisteredMpesa {
  id: string;
  phoneNumber: string; // e.g. +254797736534
  label: string;
  isDefault: boolean;
  verified: boolean;
}

export interface RegisteredBank {
  id: string;
  bankName: string;
  accountNumber: string;
  routingCode: string;
  accountHolder: string;
  isDefault: boolean;
}

export interface RegisteredCard {
  id: string;
  brand: 'visa' | 'mastercard' | 'amex';
  last4: string;
  expiryMonth: string;
  expiryYear: string;
  cardholderName: string;
  isDefault: boolean;
}

export interface RegisteredWallet {
  id: string;
  provider: 'paypal' | 'apple_pay' | 'google_pay' | 'chipper';
  emailOrId: string;
  isDefault: boolean;
}

export interface Transaction {
  id: string;
  referenceCode: string;
  accountId: string;
  accountName: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  channel: PaymentChannel;
  channelDetails: string;
  grossAmount: number;
  fee: number;
  netAmount: number;
  currency: Currency;
  timestamp: string;
  status: 'completed' | 'pending' | 'failed';
  source: string;
  destination: string;
  notes?: string;
  balanceAfter: number;
  twoFactorMethod: 'sms_otp' | 'pin' | 'authenticator';
  twoFactorVerified: boolean;
  mobileTransactionCode?: string;
  linkedTransactionId?: string;
  settlementMode?: 'daraja_b2b' | 'paypal_payout' | 'ledger_only';
  mobileSmsSent?: boolean;
  settlementNotice?: string;
  tillNumber?: string;
  storeNumber?: string;
  paypalBatchId?: string;
  paypalItemId?: string;
  paypalTransactionId?: string;
  paypalPayoutStatus?: string;
  paypalCurrency?: string;
  paypalAmount?: number;
  smsText?: string;
  smsProvider?: string;
  smsEnvironment?: 'sandbox' | 'production';
  smsMessageId?: string;
  smsDeliveryStatus?: string;
  smsCost?: string;
  smsDeduplicated?: boolean;
}

export interface PushNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'deposit' | 'withdrawal' | 'transfer' | 'balance' | 'security' | 'system';
  read: boolean;
  transactionId?: string;
  amount?: number;
  currency?: Currency;
  smsText?: string;
  referenceCode?: string;
  senderTag?: string;
  smsSent?: boolean;
  smsProvider?: string;
  smsEnvironment?: 'sandbox' | 'production';
  smsMessageId?: string;
  smsDeliveryStatus?: string;
}

export interface SecurityConfig {
  requireTwoFactor: boolean;
  preferredTwoFactor: 'sms_otp' | 'pin' | 'authenticator';
  registeredPhone: string;
  transactionPin: string;
  soundAlerts: boolean;
  browserNotifications: boolean;
}

export interface FeeQuote {
  grossAmount: number;
  fee: number;
  feeRateText: string;
  netAmount: number;
  description: string;
}
