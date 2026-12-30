import { config } from '../../config/env.js';
import { SmsMessage, SmsProvider, SmsResult } from './smsProvider.js';

/** Fast2SMS Quick SMS is intended for testing and may be subject to review. */
export class Fast2SmsProvider implements SmsProvider {
  readonly name = 'FAST2SMS';

  constructor(private readonly apiKey = config.fast2SmsApiKey) {}

  async sendSms(msg: SmsMessage): Promise<SmsResult> {
    if (!this.apiKey) return { success: false, error: 'Fast2SMS API key is not configured', isTransientError: false };
    const normalized = msg.to.replace(/[\s()-]/g, '');
    const match = normalized.match(/^(?:\+91|91)?([6-9]\d{9})$/);
    if (!match) return { success: false, error: 'Fast2SMS Quick SMS requires an Indian mobile number', isTransientError: false };

    try {
      const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: this.apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ route: 'q', message: msg.message, numbers: match[1] }),
      });
      const body = await response.json().catch(() => null) as { return?: boolean; request_id?: string } | null;
      if (response.ok && body?.return === true && typeof body.request_id === 'string' && body.request_id) {
        return { success: true, messageId: body.request_id };
      }
      return { success: false, error: `Fast2SMS rejected the request (HTTP ${response.status})`, isTransientError: response.status === 429 || response.status >= 500 };
    } catch {
      return { success: false, error: 'Could not reach Fast2SMS; delivery status is unknown', isTransientError: false };
    }
  }
}

export const fast2SmsProvider = new Fast2SmsProvider();
