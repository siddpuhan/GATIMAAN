import { SmsProvider } from './smsProvider.js';
import { consoleSmsProvider } from './consoleSmsProvider.js';

export * from './smsProvider.js';
export * from './consoleSmsProvider.js';

/**
 * Returns the configured active SMS provider.
 * Defaults to ConsoleSmsProvider.
 */
export function getActiveSmsProvider(): SmsProvider {
  return consoleSmsProvider;
}
