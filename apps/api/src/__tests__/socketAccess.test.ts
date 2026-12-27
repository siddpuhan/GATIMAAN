import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { io as createClient, Socket } from 'socket.io-client';
import { REALTIME_TOPICS, SubscriptionAck, UserRole } from '@gatimaan/shared';
import { initSocketServer, closeSocketServer } from '../realtime/socketServer.js';

describe('Private Socket.IO room access', () => {
  const server = http.createServer();
  const clients: Socket[] = [];
  initSocketServer(server, async (token) => {
    if (token === 'valid-customer') return { clerkUserId: 'customer-1', role: UserRole.CUSTOMER };
    throw new Error('Invalid token');
  });

  async function connect(token?: string): Promise<Socket> {
    if (!server.listening) {
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    }
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing test server address');
    const client = createClient(`http://127.0.0.1:${address.port}`, {
      transports: ['websocket'],
      reconnection: false,
      auth: token ? { token } : {},
    });
    clients.push(client);
    await new Promise<void>((resolve, reject) => {
      client.once('connect', resolve);
      client.once('connect_error', reject);
    });
    return client;
  }

  async function subscribe(client: Socket, topic: string, data: object): Promise<SubscriptionAck> {
    return new Promise((resolve) => client.emit(topic, data, resolve));
  }

  after(async () => {
    clients.forEach((client) => client.disconnect());
    await closeSocketServer();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('keeps queue totals public while refusing private rooms to anonymous visitors', async () => {
    const client = await connect();
    assert.equal((await subscribe(client, REALTIME_TOPICS.QUEUE_SUBSCRIBE, { serviceId: 'service-1' })).success, true);
    assert.equal((await subscribe(client, REALTIME_TOPICS.TICKET_SUBSCRIBE, { ticketId: 'ticket-1' })).success, false);
    assert.equal((await subscribe(client, REALTIME_TOPICS.USER_SUBSCRIBE, { userId: 'customer-1' })).success, false);
    assert.equal((await subscribe(client, REALTIME_TOPICS.FOOTFALL_SUBSCRIBE, {})).success, false);
    assert.equal((await subscribe(client, REALTIME_TOPICS.PREDICTION_SUBSCRIBE, {})).success, false);
  });

  it('rejects another user notification room even with a valid session', async () => {
    const client = await connect('valid-customer');
    assert.equal((await subscribe(client, REALTIME_TOPICS.USER_SUBSCRIBE, { userId: 'customer-2' })).success, false);
  });
});
