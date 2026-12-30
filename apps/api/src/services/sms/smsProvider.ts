export interface SmsMessage {
  to: string;
  message: string;
  ticketId?: string | null;
  userId?: string | null;
  idempotencyKey?: string;
}

export interface SmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
  isTransientError?: boolean;
}

export interface SmsProvider {
  readonly name: string;
  sendSms(msg: SmsMessage): Promise<SmsResult>;
}
