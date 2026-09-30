import { useEffect, useState, useRef } from 'react';
import {
  REALTIME_EVENTS,
  REALTIME_TOPICS,
  TicketUpdatedPayload,
  QueueUpdatedPayload,
  FootfallUpdatedPayload,
  PredictionUpdatedPayload,
  ServiceUpdatedPayload,
  NotificationCreatedPayload,
} from '@gatimaan/shared';
import { getSocket } from '../lib/socket.js';

/**
 * Subscribes to realtime updates for a specific ticket.
 */
export function useTicketSubscription(
  ticketId: string | null | undefined,
  onUpdate: (payload: TicketUpdatedPayload) => void
): void {
  useEffect(() => {
    if (!ticketId) return;

    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.TICKET_SUBSCRIBE, { ticketId });
    };

    subscribe();
    socket.on('connect', subscribe);

    // Event listener
    const handleUpdate = (payload: TicketUpdatedPayload) => {
      if (payload?.ticket?.id === ticketId) {
        onUpdate(payload);
      }
    };

    socket.on(REALTIME_EVENTS.TICKET_UPDATED, handleUpdate);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.TICKET_UPDATED, handleUpdate);
      socket.emit(REALTIME_TOPICS.TICKET_UNSUBSCRIBE, { ticketId });
    };
  }, [ticketId, onUpdate]);
}

/**
 * Subscribes to realtime updates for a specific service queue.
 */
export function useQueueSubscription(
  serviceId: string | null | undefined,
  onUpdate: (payload: QueueUpdatedPayload) => void
): void {
  useEffect(() => {
    if (!serviceId) return;

    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.QUEUE_SUBSCRIBE, { serviceId });
    };

    subscribe();
    socket.on('connect', subscribe);

    // Event listener
    const handleUpdate = (payload: QueueUpdatedPayload) => {
      if (payload?.serviceId === serviceId) {
        onUpdate(payload);
      }
    };

    socket.on(REALTIME_EVENTS.QUEUE_UPDATED, handleUpdate);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.QUEUE_UPDATED, handleUpdate);
      socket.emit(REALTIME_TOPICS.QUEUE_UNSUBSCRIBE, { serviceId });
    };
  }, [serviceId, onUpdate]);
}

/**
 * Subscribes to global service catalog updates (create, update, activate, deactivate).
 */
export function useServicesSubscription(
  onUpdate: (payload: ServiceUpdatedPayload) => void
): void {
  useEffect(() => {
    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.SERVICES_SUBSCRIBE);
    };

    subscribe();
    socket.on('connect', subscribe);

    socket.on(REALTIME_EVENTS.SERVICE_UPDATED, onUpdate);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.SERVICE_UPDATED, onUpdate);
      socket.emit(REALTIME_TOPICS.SERVICES_UNSUBSCRIBE);
    };
  }, [onUpdate]);
}

/**
 * Subscribes to global footfall updates.
 */
export function useFootfallSubscription(
  onUpdate: (payload: FootfallUpdatedPayload) => void
): void {
  const onUpdateRef = useRef(onUpdate);
  onUpdateRef.current = onUpdate;

  useEffect(() => {
    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.FOOTFALL_SUBSCRIBE);
    };

    const handleUpdate = (payload: FootfallUpdatedPayload) => {
      onUpdateRef.current?.(payload);
    };

    subscribe();
    socket.on('connect', subscribe);

    socket.on(REALTIME_EVENTS.FOOTFALL_UPDATED, handleUpdate);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.FOOTFALL_UPDATED, handleUpdate);
      socket.emit(REALTIME_TOPICS.FOOTFALL_UNSUBSCRIBE);
    };
  }, []);
}

/**
 * Subscribes to prediction updates.
 */
export function usePredictionSubscription(
  onUpdate: (payload: PredictionUpdatedPayload) => void
): void {
  useEffect(() => {
    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.PREDICTION_SUBSCRIBE);
    };

    subscribe();
    socket.on('connect', subscribe);

    socket.on(REALTIME_EVENTS.PREDICTION_UPDATED, onUpdate);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.PREDICTION_UPDATED, onUpdate);
      socket.emit(REALTIME_TOPICS.PREDICTION_UNSUBSCRIBE);
    };
  }, [onUpdate]);
}

/**
 * Returns the current Socket.IO connection status.
 */
export function useSocketStatus(): boolean {
  const socket = getSocket();
  const [connected, setConnected] = useState<boolean>(socket.connected);

  useEffect(() => {
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    if (socket.connected !== connected) {
      setConnected(socket.connected);
    }

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, [socket, connected]);

  return connected;
}

/**
 * Subscribes to realtime in-app notifications for an authenticated user.
 */
export function useUserNotifications(
  userId: string | null | undefined,
  onNotification: (payload: NotificationCreatedPayload) => void
): void {
  useEffect(() => {
    if (!userId) return;

    const socket = getSocket();

    const subscribe = () => {
      socket.emit(REALTIME_TOPICS.USER_SUBSCRIBE, { userId });
    };

    subscribe();
    socket.on('connect', subscribe);

    const handleNotification = (payload: NotificationCreatedPayload) => {
      if (payload?.notification?.userId === userId) {
        onNotification(payload);
      }
    };

    socket.on(REALTIME_EVENTS.NOTIFICATION_CREATED, handleNotification);

    return () => {
      socket.off('connect', subscribe);
      socket.off(REALTIME_EVENTS.NOTIFICATION_CREATED, handleNotification);
      socket.emit(REALTIME_TOPICS.USER_UNSUBSCRIBE, { userId });
    };
  }, [userId, onNotification]);
}

