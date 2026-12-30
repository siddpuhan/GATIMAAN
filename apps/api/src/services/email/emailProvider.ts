export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  ticketId?: string | null;
  userId?: string | null;
  idempotencyKey?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  isTransientError?: boolean;
}

export interface EmailProvider {
  readonly name: string;
  sendEmail(msg: EmailMessage): Promise<EmailResult>;
}
