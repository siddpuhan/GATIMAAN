import { config } from '../../config/env.js';
import { EmailProvider, EmailMessage, EmailResult } from './emailProvider.js';

/**
 * ResendEmailProvider
 *
 * Sends transactional emails via Resend's REST API using Node's built-in fetch.
 * Supports Idempotency-Key header for duplicate prevention.
 * Requires RESEND_API_KEY and EMAIL_FROM.
 */
export class ResendEmailProvider implements EmailProvider {
  readonly name = 'RESEND';

  async sendEmail(msg: EmailMessage): Promise<EmailResult> {
    const apiKey = config.resendApiKey;
    const from = config.emailFrom;

    if (!apiKey || !from) {
      return {
        success: false,
        error: 'Resend email provider credentials are not configured',
        isTransientError: false,
      };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };
    if (msg.idempotencyKey) {
      headers['Idempotency-Key'] = msg.idempotencyKey;
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
          ...(msg.html ? { html: msg.html } : {}),
        }),
      });

      if (response.ok) {
        const data = (await response.json().catch(() => ({}))) as { id?: string };
        return {
          success: true,
          messageId: data.id || `resend-${Date.now()}`,
        };
      }

      const isTransientError = response.status === 429 || response.status >= 500;
      return {
        success: false,
        error: `Resend API error (HTTP ${response.status})`,
        isTransientError,
      };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Network error calling Resend API',
        isTransientError: true,
      };
    }
  }
}

export const resendEmailProvider = new ResendEmailProvider();
