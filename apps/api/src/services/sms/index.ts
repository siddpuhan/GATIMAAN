import { config } from '../../config/env.js';
import { SmsProvider } from './smsProvider.js';
import { consoleSmsProvider } from './consoleSmsProvider.js';
import { twilioSmsProvider } from './twilioSmsProvider.js';
import { fast2SmsProvider } from './fast2SmsProvider.js';

export * from './smsProvider.js';
export * from './consoleSmsProvider.js';
export * from './twilioSmsProvider.js';
export * from './fast2SmsProvider.js';

let testSmsProviderOverride: SmsProvider | null = null;

/**
 * Allows tests to inject a deterministic SMS provider test double.
 */
export function setSmsProviderForTest(provider: SmsProvider | null): void {
  testSmsProviderOverride = provider;
}

/**
 * Returns the configured active SMS provider.
 * Defaults to ConsoleSmsProvider when no external provider is selected.
 */
export function getActiveSmsProvider(): SmsProvider {
  if (testSmsProviderOverride) {
    return testSmsProviderOverride;
  }
  if (config.smsProvider === 'twilio') {
    return twilioSmsProvider;
  }
  if (config.smsProvider === 'fast2sms') {
    return fast2SmsProvider;
  }
  return consoleSmsProvider;
}
