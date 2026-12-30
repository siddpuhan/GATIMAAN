import { SmsProvider, SmsMessage, SmsResult } from './smsProvider.js';

/**
 * ConsoleSmsProvider
 *
 * Safe development/test double for SMS delivery.
 * Never logs recipient phone numbers or message contents.
 */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'CONSOLE';

  async sendSms(_msg: SmsMessage): Promise<SmsResult> {
    return {
      success: false,
      error: 'SMS provider is not configured; message was not sent',
      isTransientError: false,
    };
  }
}

export const consoleSmsProvider = new ConsoleSmsProvider();
