import { Currency, PaymentChannel, FeeQuote } from '../types/banking';

export function calculateFee(
  type: 'deposit' | 'withdrawal' | 'transfer',
  channel: PaymentChannel,
  amount: number,
  currency: Currency
): FeeQuote {
  if (amount <= 0 || isNaN(amount)) {
    return {
      grossAmount: 0,
      fee: 0,
      feeRateText: '0%',
      netAmount: 0,
      description: 'Enter an amount to see fee breakdown',
    };
  }

  // Internal transfers between owned accounts are always free
  if (channel === 'internal' || type === 'transfer') {
    return {
      grossAmount: amount,
      fee: 0,
      feeRateText: 'Free (0%)',
      netAmount: amount,
      description: 'Zero transaction fee for internal vault transfers',
    };
  }

  let fee = 0;
  let feeRateText = 'Free';
  let description = '';

  if (type === 'deposit') {
    switch (channel) {
      case 'mpesa':
        // M-Pesa deposits are 100% free of charge (Instant STK Push promo)
        fee = 0;
        feeRateText = '0% (Free Top-up)';
        description = 'Safaricom M-Pesa instant deposit with zero surcharge';
        break;
      case 'bank':
        // Direct bank EFT/ACH deposit is free
        fee = 0;
        feeRateText = '0% (Free ACH)';
        description = 'Direct automated clearing house bank deposit with 0 fee';
        break;
      case 'card':
        // Minimal card processing interchange capped for high-value transactions
        fee = Math.min(currency === 'KES' ? 2500 : 25, Math.max(currency === 'KES' ? 10 : 0.15, +(amount * 0.008).toFixed(2)));
        feeRateText = '0.8% (Capped)';
        description = 'Standard Visa / Mastercard processing network rate';
        break;
      case 'wallet':
        fee = Math.min(currency === 'KES' ? 1500 : 15, +(amount * 0.005).toFixed(2));
        feeRateText = '0.5% (Capped)';
        description = 'Digital wallet gateway network charge';
        break;
      default:
        fee = 0;
        feeRateText = 'Free';
        description = 'Standard transaction';
    }

    // For deposit: grossAmount = what user pays from external source, netAmount = what lands in account
    // Or grossAmount = deposit requested, account credited with grossAmount - fee (or user pays gross + fee)
    // Standard banking: User deposits grossAmount, fee is deducted or 0 fee applied
    const netAmount = Math.max(0, +(amount - fee).toFixed(2));
    return {
      grossAmount: amount,
      fee,
      feeRateText,
      netAmount,
      description,
    };
  } else {
    // Withdrawal
    switch (channel) {
      case 'mpesa':
        // Minimal Safaricom tiered withdrawal fee
        if (currency === 'KES') {
          if (amount <= 1000) fee = 10;
          else if (amount <= 5000) fee = 15;
          else if (amount <= 20000) fee = 25;
          else fee = 35;
          feeRateText = `KES ${fee} flat`;
        } else {
          fee = +(Math.min(1.5, Math.max(0.1, amount * 0.003))).toFixed(2);
          feeRateText = '0.3%';
        }
        description = 'Minimal Safaricom B2C disbursement gateway charge';
        break;
      case 'till':
        fee = 0;
        feeRateText = '0% (Free Till Settlement)';
        description = 'Direct settlement to M-Pesa Buy Goods Till 1878889 (Store 1411049)';
        break;
      case 'bank':
        fee = currency === 'KES' ? 20 : 0.25;
        feeRateText = currency === 'KES' ? 'KES 20 flat' : '$0.25 flat';
        description = 'Interbank automated clearing fee';
        break;
      case 'card':
        fee = +(amount * 0.01).toFixed(2);
        feeRateText = '1.0%';
        description = 'Direct card debit disbursement network fee';
        break;
      case 'wallet':
        fee = +(amount * 0.006).toFixed(2);
        feeRateText = '0.6%';
        description = 'Instant wallet settlement fee';
        break;
      default:
        fee = 0;
        feeRateText = 'Free';
        description = 'Standard withdrawal';
    }

    // For withdrawal: user receives grossAmount - fee into their external destination,
    // and account balance is debited by grossAmount
    const netAmount = Math.max(0, +(amount - fee).toFixed(2));
    return {
      grossAmount: amount,
      fee,
      feeRateText,
      netAmount,
      description,
    };
  }
}
