import { config } from '../../config/env.js';
import { SmsProvider, SmsMessage, SmsResult } from './smsProvider.js';

/**
 * TwilioSmsProvider
 *
 * Sends SMS via Twilio's REST API using Node's built-in fetch.
 * Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER.
 */
export class TwilioSmsProvider implements SmsProvider {
  readonly name = 'TWILIO';

  async sendSms(msg: SmsMessage): Promise<SmsResult> {
    const accountSid = config.twilioAccountSid;
    const authToken = config.twilioAuthToken;
    const fromNumber = config.twilioFromNumber;

    if (!accountSid || !authToken || !fromNumber) {
      return {
        success: false,
        error: 'Twilio SMS provider credentials are not configured',
        isTransientError: false,
      };
    }

    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
    const body = new URLSearchParams({
      To: msg.to,
      From: fromNumber,
      Body: msg.message,
    });

    const headers: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (msg.idempotencyKey) {
      headers['I-Twilio-Idempotency-Token'] = msg.idempotencyKey;
    }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: body.toString(),
      });

      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { sid?: string };
        return {
          success: true,
          messageId: data.sid || `twilio-${Date.now()}`,
        };
      }

      const isTransientError = response.status === 429 || response.status >= 500;
      return {
        success: false,
        error: `Twilio API error (HTTP ${response.status})`,
        isTransientError,
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Network error calling Twilio API',
        isTransientError: true,
      };
    }
  }
}

export const twilioSmsProvider = new TwilioSmsProvider();
