import { config } from '../../config/env.js';
import { EmailProvider } from './emailProvider.js';
import { consoleEmailProvider } from './consoleEmailProvider.js';
import { resendEmailProvider } from './resendEmailProvider.js';

export * from './emailProvider.js';
export * from './consoleEmailProvider.js';
export * from './resendEmailProvider.js';

let testEmailProviderOverride: EmailProvider | null = null;

/**
 * Allows tests to inject a deterministic Email provider test double.
 */
export function setEmailProviderForTest(provider: EmailProvider | null): void {
  testEmailProviderOverride = provider;
}

/**
 * Returns the configured active Email provider.
 * Defaults to ConsoleEmailProvider when no external provider is selected.
 */
export function getActiveEmailProvider(): EmailProvider {
  if (testEmailProviderOverride) {
    return testEmailProviderOverride;
  }
  if (config.emailProvider === 'resend') {
    return resendEmailProvider;
  }
  return consoleEmailProvider;
}
