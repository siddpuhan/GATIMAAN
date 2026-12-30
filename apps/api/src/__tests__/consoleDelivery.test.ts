import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { consoleSmsProvider } from '../services/sms/consoleSmsProvider.js';
import { consoleEmailProvider } from '../services/email/consoleEmailProvider.js';

describe('Unconfigured message providers', () => {
  it('does not report an SMS as sent', async () => {
    const result = await consoleSmsProvider.sendSms({ to: '+15555550123', message: 'Test' });
    assert.equal(result.success, false);
    assert.equal(result.isTransientError, false);
  });

  it('does not report an email as sent', async () => {
    const result = await consoleEmailProvider.sendEmail({ to: 'test@example.com', subject: 'Test', text: 'Test' });
    assert.equal(result.success, false);
    assert.equal(result.isTransientError, false);
  });
});
