import { REALTIME_EVENTS, TicketUpdatedPayload, QueueUpdatedPayload } from '@gatimaan/shared';
import { eventBus } from './eventBus.js';
import { notificationService } from '../services/notificationService.js';

let isSubscriberInitialized = false;

/**
 * Initializes in-process eventBus subscribers for Notification generation.
 * Decouples the queue engine from direct notification service dependencies.
 */
export function initNotificationSubscribers(): void {
  if (isSubscriberInitialized) {
    return;
  }

  // 1. Listen for Ticket Lifecycle transitions (ISSUED, CALLED, COMPLETED)
  eventBus.on(REALTIME_EVENTS.TICKET_UPDATED, (payload: TicketUpdatedPayload) => {
    if (!payload?.ticket) return;

    if (payload.action === 'ISSUED') {
      void notificationService.handleTicketIssued(payload.ticket);
    } else if (payload.action === 'CALLED') {
      void notificationService.handleTicketCalled(payload.ticket);
    } else if (payload.action === 'COMPLETED') {
      void notificationService.handleTicketCompleted(payload.ticket);
    }
  });

  // 2. Listen for Queue updates & calculate approaching turns (e.g. 2 people ahead)
  eventBus.on(REALTIME_EVENTS.QUEUE_UPDATED, (payload: QueueUpdatedPayload) => {
    if (!payload?.serviceId) return;
    void notificationService.checkApproachingTurns(payload.serviceId);
  });

  isSubscriberInitialized = true;
}
