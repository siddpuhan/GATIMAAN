import { EmailProvider, EmailMessage, EmailResult } from './emailProvider.js';

/**
 * ConsoleEmailProvider
 *
 * Safe development/test double for email delivery.
 * Never logs recipient email addresses or message contents.
 */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'CONSOLE';

  async sendEmail(_msg: EmailMessage): Promise<EmailResult> {
    return {
      success: false,
      error: 'Email provider is not configured; message was not sent',
      isTransientError: false,
    };
  }
}

export const consoleEmailProvider = new ConsoleEmailProvider();
