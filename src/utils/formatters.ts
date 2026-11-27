import { Currency } from '../types/banking';

export function formatCurrency(amount: number, currency: Currency): string {
  const safeAmount = isNaN(amount) ? 0 : amount;
  if (currency === 'KES') {
    return `KES ${safeAmount.toLocaleString('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `$${safeAmount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return isoString;
  }
}

export function formatDateOnly(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return isoString;
  }
}

export function formatTimeOnly(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return isoString;
  }
}

export function generateReferenceCode(channel: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let randomStr = '';
  for (let i = 0; i < 8; i++) {
    randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
  }

  const prefix =
    channel === 'mpesa'
      ? 'MP'
      : channel === 'till'
      ? 'TL'
      : channel === 'bank'
      ? 'BK'
      : channel === 'card'
      ? 'CD'
      : channel === 'wallet'
      ? 'WL'
      : 'TX';

  return `${prefix}-${randomStr}`;
}

export function maskPhone(phone: string): string {
  if (!phone || phone.length < 7) return phone;
  const clean = phone.trim();
  return `${clean.slice(0, 4)} *** *** ${clean.slice(-2)}`;
}

export function maskAccount(accountNumber: string): string {
  if (!accountNumber || accountNumber.length < 6) return accountNumber;
  const clean = accountNumber.trim();
  return `•••• •••• ${clean.slice(-4)}`;
}

export function formatKenyaSmsTimestamp(input?: string | Date): string {
  const date = input ? new Date(input) : new Date();
  const safeDate = isNaN(date.getTime()) ? new Date() : date;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(safeDate);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const day = get('day');
  const month = get('month');
  const year = get('year');
  const hour = get('hour');
  const minute = get('minute');
  const dayPeriod = (get('dayPeriod') || '').toUpperCase();
  return `${day}/${month}/${year} at ${hour}:${minute} ${dayPeriod}`.trim();
}

