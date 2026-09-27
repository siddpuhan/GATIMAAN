export interface SmsMessage {
  to: string;
  message: string;
  ticketId?: string | null;
  userId?: string | null;
}

export interface SmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface SmsProvider {
  readonly name: string;
  sendSms(msg: SmsMessage): Promise<SmsResult>;
}
