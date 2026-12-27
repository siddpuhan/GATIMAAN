import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { IssueTicketSchema } from '@gatimaan/shared';

describe('Citizen ticket input policy', () => {
  const serviceId = '00000000-0000-4000-8000-000000000001';

  it('accepts a normal ticket request', () => {
    assert.equal(IssueTicketSchema.safeParse({ serviceId }).success, true);
  });

  it('rejects client-selected priority and unexpected fields', () => {
    assert.equal(IssueTicketSchema.safeParse({ serviceId, priority: 5 }).success, false);
    assert.equal(IssueTicketSchema.safeParse({ serviceId, role: 'ADMIN' }).success, false);
  });
});
