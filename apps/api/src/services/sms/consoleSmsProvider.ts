import { SmsProvider, SmsMessage, SmsResult } from './smsProvider.js';

/**
 * ConsoleSmsProvider
 *
 * Canonical default mock SMS provider for GATIMAAN Phase 13.
 * Logs SMS dispatches cleanly to console without external API / Twilio dependencies.
 */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'CONSOLE';

  async sendSms(msg: SmsMessage): Promise<SmsResult> {
    const messageId = `mock-sms-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`;
    console.log(
      `[ConsoleSmsProvider] 📨 SMS Dispatched to ${msg.to} | MessageId: ${messageId} | Text: "${msg.message}"`
    );
    return {
      success: true,
      messageId,
    };
  }
}

export const consoleSmsProvider = new ConsoleSmsProvider();
