import { randomUUID } from 'node:crypto';
import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  DemandLevel,
  DeviceType,
  FootfallEventType,
  NotificationChannel,
  NotificationStatus,
  TicketStatus,
  UserRole,
} from '@gatimaan/shared';

// The names and values exactly match the PostgreSQL enum types already deployed
// in Supabase. These definitions are application metadata only.
export const userRoleEnum = pgEnum('UserRole', [UserRole.CUSTOMER, UserRole.OPERATOR, UserRole.ADMIN]);
export const ticketStatusEnum = pgEnum('TicketStatus', [
  TicketStatus.WAITING,
  TicketStatus.CALLED,
  TicketStatus.SERVING,
  TicketStatus.COMPLETED,
  TicketStatus.CANCELLED,
  TicketStatus.NO_SHOW,
  TicketStatus.TRANSFERRED,
]);
export const deviceTypeEnum = pgEnum('DeviceType', [DeviceType.GATE, DeviceType.KIOSK, DeviceType.DISPLAY]);
export const footfallEventTypeEnum = pgEnum('FootfallEventType', [
  FootfallEventType.IN,
  FootfallEventType.OUT,
  FootfallEventType.SCAN,
]);
export const demandLevelEnum = pgEnum('DemandLevel', [
  DemandLevel.LOW,
  DemandLevel.MEDIUM,
  DemandLevel.HIGH,
  DemandLevel.SURGE,
]);
export const notificationChannelEnum = pgEnum('NotificationChannel', [
  NotificationChannel.SMS,
  NotificationChannel.WHATSAPP,
  NotificationChannel.WEB_PUSH,
]);
export const notificationStatusEnum = pgEnum('NotificationStatus', [
  NotificationStatus.PENDING,
  NotificationStatus.SENT,
  NotificationStatus.FAILED,
]);

const createdAt = () => timestamp('created_at', { precision: 3, mode: 'date' }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { precision: 3, mode: 'date' }).notNull().defaultNow();

export const users = pgTable('users', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  clerkUserId: text('clerk_user_id'),
  email: text('email').notNull(),
  name: text('name'),
  phone: text('phone'),
  role: userRoleEnum('role').notNull().default(UserRole.CUSTOMER),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex('users_clerk_user_id_key').on(table.clerkUserId),
  uniqueIndex('users_email_key').on(table.email),
  uniqueIndex('users_phone_key').on(table.phone),
  index('users_email_idx').on(table.email),
  index('users_phone_idx').on(table.phone),
  index('users_clerk_user_id_idx').on(table.clerkUserId),
]);

export const services = pgTable('services', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  prefix: text('prefix').notNull(),
  avgDurationMinutes: integer('avg_duration_minutes').notNull().default(15),
  priority: integer('priority').notNull().default(1),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex('services_code_key').on(table.code),
  index('services_code_idx').on(table.code),
  index('services_is_active_idx').on(table.isActive),
]);

export const counters = pgTable('counters', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  counterNumber: integer('counter_number').notNull(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex('counters_counter_number_key').on(table.counterNumber),
  index('counters_counter_number_idx').on(table.counterNumber),
  index('counters_is_active_idx').on(table.isActive),
]);

export const counterSessions = pgTable('counter_sessions', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  counterId: text('counter_id').notNull().references(() => counters.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  openedAt: timestamp('opened_at', { precision: 3, mode: 'date' }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { precision: 3, mode: 'date' }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('counter_sessions_counter_id_opened_at_idx').on(table.counterId, table.openedAt),
  index('counter_sessions_user_id_idx').on(table.userId),
  index('counter_sessions_is_active_idx').on(table.isActive),
]);

export const tickets = pgTable('tickets', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  ticketNumber: text('ticket_number').notNull(),
  serviceId: text('service_id').notNull().references(() => services.id, { onDelete: 'restrict' }),
  counterId: text('counter_id').references(() => counters.id, { onDelete: 'set null' }),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  status: ticketStatusEnum('status').notNull().default(TicketStatus.WAITING),
  priority: integer('priority').notNull().default(1),
  qrCode: text('qr_code'),
  issuedAt: timestamp('issued_at', { precision: 3, mode: 'date' }).notNull().defaultNow(),
  calledAt: timestamp('called_at', { precision: 3, mode: 'date' }),
  servedAt: timestamp('served_at', { precision: 3, mode: 'date' }),
  completedAt: timestamp('completed_at', { precision: 3, mode: 'date' }),
  cancelledAt: timestamp('cancelled_at', { precision: 3, mode: 'date' }),
  estimatedWaitSeconds: integer('estimated_wait_seconds'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('tickets_service_id_status_created_at_idx').on(table.serviceId, table.status, table.createdAt),
  index('tickets_ticket_number_idx').on(table.ticketNumber),
  index('tickets_counter_id_idx').on(table.counterId),
  index('tickets_user_id_idx').on(table.userId),
  index('tickets_status_idx').on(table.status),
  uniqueIndex('unique_serving_ticket_per_counter')
    .on(table.counterId)
    .where(sql`${table.status} = 'SERVING'`),
]);

export const devices = pgTable('devices', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  deviceId: text('device_id').notNull(),
  deviceType: deviceTypeEnum('device_type').notNull(),
  name: text('name').notNull(),
  location: text('location'),
  keyHash: text('key_hash').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  lastSeenAt: timestamp('last_seen_at', { precision: 3, mode: 'date' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  uniqueIndex('devices_device_id_key').on(table.deviceId),
  uniqueIndex('devices_key_hash_key').on(table.keyHash),
  index('devices_device_id_idx').on(table.deviceId),
  index('devices_device_type_idx').on(table.deviceType),
  index('devices_is_active_idx').on(table.isActive),
]);

export const footfallEvents = pgTable('footfall_events', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  deviceId: text('device_id').notNull().references(() => devices.id, { onDelete: 'cascade' }),
  clientEventId: text('client_event_id').notNull(),
  eventType: footfallEventTypeEnum('event_type').notNull(),
  occurredAt: timestamp('occurred_at', { precision: 3, mode: 'date' }).notNull().defaultNow(),
  metadata: jsonb('metadata'),
  createdAt: createdAt(),
}, (table) => [
  uniqueIndex('footfall_events_device_id_client_event_id_key').on(table.deviceId, table.clientEventId),
  index('footfall_events_occurred_at_idx').on(table.occurredAt),
  index('footfall_events_device_id_idx').on(table.deviceId),
]);

export const footfallSnapshots = pgTable('footfall_snapshots', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  timestamp: timestamp('timestamp', { precision: 3, mode: 'date' }).notNull().defaultNow(),
  hourOfDay: integer('hour_of_day').notNull(),
  dayOfWeek: integer('day_of_week').notNull(),
  countIn: integer('count_in').notNull().default(0),
  countOut: integer('count_out').notNull().default(0),
  netOccupancy: integer('net_occupancy').notNull().default(0),
  createdAt: createdAt(),
}, (table) => [
  index('footfall_snapshots_timestamp_idx').on(table.timestamp),
  index('footfall_snapshots_hour_of_day_day_of_week_idx').on(table.hourOfDay, table.dayOfWeek),
]);

export const predictionSnapshots = pgTable('prediction_snapshots', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  serviceId: text('service_id').references(() => services.id, { onDelete: 'cascade' }),
  timestamp: timestamp('timestamp', { precision: 3, mode: 'date' }).notNull().defaultNow(),
  predictedWaitSeconds: integer('predicted_wait_seconds').notNull(),
  predictedFootfall: integer('predicted_footfall').notNull(),
  demandLevel: demandLevelEnum('demand_level').notNull(),
  recommendation: text('recommendation'),
  createdAt: createdAt(),
}, (table) => [
  index('prediction_snapshots_service_id_idx').on(table.serviceId),
  index('prediction_snapshots_timestamp_idx').on(table.timestamp),
]);

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey().$defaultFn(randomUUID),
  ticketId: text('ticket_id').references(() => tickets.id, { onDelete: 'set null' }),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  channel: notificationChannelEnum('channel').notNull(),
  recipient: text('recipient').notNull(),
  message: text('message').notNull(),
  status: notificationStatusEnum('status').notNull().default(NotificationStatus.PENDING),
  read: boolean('read').notNull().default(false),
  sentAt: timestamp('sent_at', { precision: 3, mode: 'date' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (table) => [
  index('notifications_ticket_id_idx').on(table.ticketId),
  index('notifications_user_id_idx').on(table.userId),
  index('notifications_status_idx').on(table.status),
  index('notifications_read_idx').on(table.read),
]);

export const usersRelations = relations(users, ({ many }) => ({
  counterSessions: many(counterSessions),
  tickets: many(tickets),
  notifications: many(notifications),
}));
export const servicesRelations = relations(services, ({ many }) => ({
  tickets: many(tickets),
  predictionSnapshots: many(predictionSnapshots),
}));
export const countersRelations = relations(counters, ({ many }) => ({
  counterSessions: many(counterSessions),
  tickets: many(tickets),
}));
export const counterSessionsRelations = relations(counterSessions, ({ one }) => ({
  counter: one(counters, { fields: [counterSessions.counterId], references: [counters.id] }),
  user: one(users, { fields: [counterSessions.userId], references: [users.id] }),
}));
export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  service: one(services, { fields: [tickets.serviceId], references: [services.id] }),
  counter: one(counters, { fields: [tickets.counterId], references: [counters.id] }),
  user: one(users, { fields: [tickets.userId], references: [users.id] }),
  notifications: many(notifications),
}));
export const devicesRelations = relations(devices, ({ many }) => ({ footfallEvents: many(footfallEvents) }));
export const footfallEventsRelations = relations(footfallEvents, ({ one }) => ({
  device: one(devices, { fields: [footfallEvents.deviceId], references: [devices.id] }),
}));
export const predictionSnapshotsRelations = relations(predictionSnapshots, ({ one }) => ({
  service: one(services, { fields: [predictionSnapshots.serviceId], references: [services.id] }),
}));
export const notificationsRelations = relations(notifications, ({ one }) => ({
  ticket: one(tickets, { fields: [notifications.ticketId], references: [tickets.id] }),
  user: one(users, { fields: [notifications.userId], references: [users.id] }),
}));

export const schema = {
  users,
  services,
  counters,
  counterSessions,
  tickets,
  devices,
  footfallEvents,
  footfallSnapshots,
  predictionSnapshots,
  notifications,
};
