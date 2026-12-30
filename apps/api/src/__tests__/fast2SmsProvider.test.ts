import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Fast2SmsProvider } from '../services/sms/fast2SmsProvider.js';

describe('Fast2SMS provider', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });

  it('sends a normalized Indian number and accepts only a confirmed request ID', async () => {
    globalThis.fetch = async (_url, init) => {
      assert.equal((init?.headers as Record<string, string>).authorization, 'test-key');
      assert.deepEqual(JSON.parse(String(init?.body)), { route: 'q', message: 'Test', numbers: '9876543210' });
      return new Response(JSON.stringify({ return: true, request_id: 'req-1' }), { status: 200 });
    };
    const result = await new Fast2SmsProvider('test-key').sendSms({ to: '+91-9876543210', message: 'Test' });
    assert.deepEqual(result, { success: true, messageId: 'req-1' });
  });

  it('rejects API failures even when the HTTP status is 200', async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({ return: false }), { status: 200 });
    const result = await new Fast2SmsProvider('test-key').sendSms({ to: '9876543210', message: 'Test' });
    assert.equal(result.success, false);
  });

  it('does not send invalid numbers or retry an ambiguous network failure', async () => {
    let requests = 0;
    globalThis.fetch = async () => { requests++; throw new Error('network'); };
    const provider = new Fast2SmsProvider('test-key');
    assert.equal((await provider.sendSms({ to: '+12025550123', message: 'Test' })).success, false);
    assert.equal(requests, 0);
    const result = await provider.sendSms({ to: '9876543210', message: 'Test' });
    assert.equal(result.isTransientError, false);
  });
});
