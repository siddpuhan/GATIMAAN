export const GATIMAAN_VERSION = '0.1.0';

export interface HealthCheckResponse {
  status: 'ok' | 'error';
  timestamp: string;
  uptime: number;
  version: string;
}

// Canonical User Roles (§1)
export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  OPERATOR = 'OPERATOR',
  ADMIN = 'ADMIN',
}

// Canonical Ticket Lifecycle States (§5)
export enum TicketStatus {
  WAITING = 'WAITING',
  CALLED = 'CALLED',
  SERVING = 'SERVING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
  NO_SHOW = 'NO_SHOW',
  TRANSFERRED = 'TRANSFERRED',
}

// Canonical Hardware Device Types (§6)
export enum DeviceType {
  GATE = 'GATE',
  KIOSK = 'KIOSK',
  DISPLAY = 'DISPLAY',
}

// Canonical Footfall Ingestion Event Types (§7)
export enum FootfallEventType {
  IN = 'IN',
  OUT = 'OUT',
  SCAN = 'SCAN',
}

// Canonical Prediction Demand Levels (§7)
export enum DemandLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  SURGE = 'SURGE',
}

// Canonical Notification Channels (§10)
export enum NotificationChannel {
  SMS = 'SMS',
  EMAIL = 'EMAIL',
  WHATSAPP = 'WHATSAPP',
  WEB_PUSH = 'WEB_PUSH',
}

// Canonical Notification Dispatch Status (§10)
export enum NotificationStatus {
  PENDING = 'PENDING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

// Canonical Notification Event Types (Phase 2 Automation)
export enum NotificationEventType {
  TICKET_ISSUED = 'TICKET_ISSUED',
  TICKET_CALLED = 'TICKET_CALLED',
  TICKET_COMPLETED = 'TICKET_COMPLETED',
  APPOINTMENT_BOOKED = 'APPOINTMENT_BOOKED',
  APPOINTMENT_REMINDER = 'APPOINTMENT_REMINDER',
  APPOINTMENT_RESCHEDULED = 'APPOINTMENT_RESCHEDULED',
}

// Durable Notification Delivery Job Status (Phase 2 Automation)
export enum NotificationJobStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

// Authenticated User Context Interface
export interface AuthUser {
  id: string;
  clerkUserId: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// Zod Schemas & DTO Types for Services & Counters (Phase 4)
// ---------------------------------------------------------------------------
import { z } from 'zod';

export const CreateAppointmentSlotSchema = z.object({
  serviceId: z.string().uuid(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  capacity: z.number().int().min(1).max(1000),
}).strict().refine((v) => new Date(v.endsAt) > new Date(v.startsAt), { message: 'End time must be after start time' });
export type CreateAppointmentSlotInput = z.infer<typeof CreateAppointmentSlotSchema>;
export const BookAppointmentSchema = z.object({ slotId: z.string().uuid() }).strict();
export const UpdateAppointmentSlotSchema = z.object({ capacity: z.number().int().min(1).max(1000).optional(), isActive: z.boolean().optional() }).strict().refine((v) => v.capacity !== undefined || v.isActive !== undefined, { message: 'No changes supplied' });
export interface AppointmentSlotDTO { id: string; serviceId: string; startsAt: string; endsAt: string; capacity: number; available: number; isActive: boolean; }
export interface AppointmentDTO { id: string; slotId: string; status: 'BOOKED' | 'CHECKED_IN' | 'CANCELLED' | 'NO_SHOW'; ticketId: string | null; startsAt: string; endsAt: string; serviceName: string; serviceId: string; }

export const CreateServiceSchema = z.object({
  code: z.string().min(2, 'Code must be at least 2 characters').max(10).trim().toUpperCase(),
  name: z.string().min(1, 'Name is required').max(100).trim(),
  description: z.string().max(500).trim().optional().nullable(),
  requiredDocuments: z.string().max(2000).trim().optional().nullable(),
  visitLocation: z.string().max(500).trim().optional().nullable(),
  serviceHours: z.string().max(500).trim().optional().nullable(),
  prefix: z.string().min(1, 'Prefix is required').max(5).trim().toUpperCase(),
  avgDurationMinutes: z.number().int().positive('Average duration must be positive').default(15),
  priority: z.number().int().min(1, 'Priority must be at least 1').default(1),
  isActive: z.boolean().default(true),
});

export type CreateServiceInput = z.infer<typeof CreateServiceSchema>;

export const UpdateServiceSchema = z.object({
  code: z.string().min(2).max(10).trim().toUpperCase().optional(),
  name: z.string().min(1).max(100).trim().optional(),
  description: z.string().max(500).trim().optional().nullable(),
  requiredDocuments: z.string().max(2000).trim().optional().nullable(),
  visitLocation: z.string().max(500).trim().optional().nullable(),
  serviceHours: z.string().max(500).trim().optional().nullable(),
  prefix: z.string().min(1).max(5).trim().toUpperCase().optional(),
  avgDurationMinutes: z.number().int().positive().optional(),
  priority: z.number().int().min(1).optional(),
  isActive: z.boolean().optional(),
});

export type UpdateServiceInput = z.infer<typeof UpdateServiceSchema>;

export const ServiceStatusSchema = z.object({
  isActive: z.boolean(),
});

export type ServiceStatusInput = z.infer<typeof ServiceStatusSchema>;

export interface ServiceDTO {
  id: string;
  code: string;
  name: string;
  description: string | null;
  requiredDocuments?: string | null;
  visitLocation?: string | null;
  serviceHours?: string | null;
  prefix: string;
  avgDurationMinutes: number;
  priority: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export const CreateCounterSchema = z.object({
  counterNumber: z.number().int().positive('Counter number must be a positive integer'),
  name: z.string().min(1, 'Name is required').max(100).trim(),
  isActive: z.boolean().default(true),
});

export type CreateCounterInput = z.infer<typeof CreateCounterSchema>;

export const UpdateCounterSchema = z.object({
  counterNumber: z.number().int().positive().optional(),
  name: z.string().min(1).max(100).trim().optional(),
  isActive: z.boolean().optional(),
});

export type UpdateCounterInput = z.infer<typeof UpdateCounterSchema>;

export const CounterStatusSchema = z.object({
  isActive: z.boolean(),
});

export type CounterStatusInput = z.infer<typeof CounterStatusSchema>;

export interface CounterSessionDTO {
  id: string;
  counterId: string;
  userId: string;
  openedAt: Date | string;
  endedAt: Date | string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
  user?: {
    id: string;
    name: string | null;
    email: string;
    clerkUserId?: string | null;
  };
}

export interface CounterDTO {
  id: string;
  counterNumber: number;
  name: string;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface CounterWithSessionDTO extends CounterDTO {
  currentSession: CounterSessionDTO | null;
}

// ---------------------------------------------------------------------------
// Zod Schemas & DTO Types for Queue Engine & Tickets (Phase 6)
// ---------------------------------------------------------------------------

export const IssueTicketSchema = z.object({
  serviceId: z.string().uuid('Valid service ID is required'),
  priority: z.literal(1).optional(),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{10,15}$/, 'Valid phone number (10-15 digits) is required')
    .optional()
    .nullable()
    .or(z.literal('')),
  contactEmail: z
    .string()
    .trim()
    .email('Valid email address is required')
    .optional()
    .nullable()
    .or(z.literal('')),
}).strict();

export type IssueTicketInput = z.input<typeof IssueTicketSchema>;

export const CallNextTicketSchema = z.object({
  counterId: z.string().uuid('Valid counter ID is required'),
  serviceId: z.string().uuid('Valid service ID must be UUID').optional(),
});

export type CallNextTicketInput = z.infer<typeof CallNextTicketSchema>;

export const DeskActionSchema = z.object({
  counterId: z.string().uuid('Valid counter ID is required'),
});

export type DeskActionInput = z.infer<typeof DeskActionSchema>;

export interface TicketDTO {
  id: string;
  ticketNumber: string;
  serviceId: string;
  counterId: string | null;
  userId: string | null;
  status: TicketStatus;
  priority: number;
  qrCode: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  issuedAt: Date | string;
  calledAt: Date | string | null;
  servedAt: Date | string | null;
  completedAt: Date | string | null;
  cancelledAt: Date | string | null;
  estimatedWaitSeconds: number | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  service?: {
    id: string;
    code: string;
    name: string;
    prefix: string;
    avgDurationMinutes: number;
  };
  counter?: {
    id: string;
    counterNumber: number;
    name: string;
  } | null;
}

export interface QueuePositionDTO {
  ticketId: string;
  ticketNumber: string;
  serviceId: string;
  serviceName: string;
  status: TicketStatus;
  position: number;
  aheadCount: number;
  estimatedWaitSeconds: number | null;
  issuedAt: Date | string;
}

// ---------------------------------------------------------------------------
// Realtime Events & Subscription Contracts (Phase 7)
// ---------------------------------------------------------------------------

export const REALTIME_EVENTS = {
  TICKET_UPDATED: 'ticket.updated',
  QUEUE_UPDATED: 'queue.updated',
  FOOTFALL_UPDATED: 'footfall.updated',
  PREDICTION_UPDATED: 'prediction.updated',
  SERVICE_UPDATED: 'service.updated',
  NOTIFICATION_CREATED: 'notification.created',
} as const;

export type RealtimeEventName = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

export const REALTIME_TOPICS = {
  TICKET_SUBSCRIBE: 'ticket:subscribe',
  TICKET_UNSUBSCRIBE: 'ticket:unsubscribe',
  QUEUE_SUBSCRIBE: 'queue:subscribe',
  QUEUE_UNSUBSCRIBE: 'queue:unsubscribe',
  FOOTFALL_SUBSCRIBE: 'footfall:subscribe',
  FOOTFALL_UNSUBSCRIBE: 'footfall:unsubscribe',
  PREDICTION_SUBSCRIBE: 'prediction:subscribe',
  PREDICTION_UNSUBSCRIBE: 'prediction:unsubscribe',
  SERVICES_SUBSCRIBE: 'services:subscribe',
  SERVICES_UNSUBSCRIBE: 'services:unsubscribe',
  USER_SUBSCRIBE: 'user:subscribe',
  USER_UNSUBSCRIBE: 'user:unsubscribe',
} as const;

export type RealtimeTopic = (typeof REALTIME_TOPICS)[keyof typeof REALTIME_TOPICS];

export type TicketActionType = 'ISSUED' | 'CALLED' | 'SERVING' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED';

export interface TicketUpdatedPayload {
  ticket: TicketDTO;
  action: TicketActionType;
}

export interface QueueUpdatedPayload {
  serviceId: string;
  waitingCount: number;
  activeCountersCount: number;
  estimatedWaitSeconds?: number | null;
  demandLevel?: DemandLevel;
  timestamp: string;
}

export type ServiceActionType = 'CREATED' | 'UPDATED' | 'STATUS_CHANGED';

export interface ServiceUpdatedPayload {
  service: ServiceDTO;
  action: ServiceActionType;
}

export interface FootfallUpdatedPayload {
  eventType: FootfallEventType;
  gateId: string;
  currentOccupancy: number;
  timestamp: string;
}

export interface PredictionUpdatedPayload {
  serviceId: string;
  predictedWaitSeconds: number;
  demandLevel: DemandLevel;
  timestamp: string;
}

export interface TicketSubscriptionInput {
  ticketId: string;
}

export interface QueueSubscriptionInput {
  serviceId: string;
}

export interface SubscriptionAck {
  success: boolean;
  room: string;
  message?: string;
}

// ---------------------------------------------------------------------------
// IoT & Footfall Schemas & DTO Types (Phase 11)
// ---------------------------------------------------------------------------


export const GetFootfallQuerySchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)').optional(),
});

export type GetFootfallQueryInput = z.infer<typeof GetFootfallQuerySchema>;

export interface DeviceDTO {
  id: string;
  deviceId: string;
  deviceType: DeviceType;
  name: string;
  location: string | null;
  isActive: boolean;
  lastSeenAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface FootfallEventDTO {
  id: string;
  deviceId: string;
  clientEventId: string;
  eventType: FootfallEventType;
  occurredAt: Date | string;
  metadata: Record<string, unknown> | null;
  createdAt: Date | string;
}

export interface FootfallEventWithDeviceDTO extends FootfallEventDTO {
  device?: {
    id: string;
    deviceId: string;
    name: string;
    location: string | null;
    deviceType: DeviceType;
    isActive: boolean;
    lastSeenAt: Date | string | null;
  } | null;
}

export interface FootfallSnapshotDTO {
  id: string;
  timestamp: Date | string;
  hourOfDay: number;
  dayOfWeek: number;
  countIn: number;
  countOut: number;
  netOccupancy: number;
  createdAt: Date | string;
}

export interface FootfallSummaryDTO {
  currentOccupancy: number;
  todayCountIn: number;
  todayCountOut: number;
  peakOccupancyToday: number;
  lastEventAt: Date | string | null;
}

// ---------------------------------------------------------------------------
// Prediction Schemas & DTO Types (Phase 12)
// ---------------------------------------------------------------------------

export const GetPredictionQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format (YYYY-MM-DD)').optional(),
  serviceId: z.string().uuid('Invalid service UUID').optional(),
});

export type GetPredictionQueryInput = z.infer<typeof GetPredictionQuerySchema>;

export interface PredictionSnapshotDTO {
  id: string;
  serviceId: string | null;
  timestamp: Date | string;
  predictedWaitSeconds: number;
  predictedFootfall: number;
  demandLevel: DemandLevel;
  recommendation: string | null;
  createdAt: Date | string;
  service?: ServiceDTO | null;
}

export interface PredictionSummaryDTO {
  serviceId: string;
  serviceName: string;
  serviceCode: string;
  waitingCount: number;
  activeCountersCount: number;
  forecastedFootfallNextHour: number;
  predictedWaitSeconds: number;
  demandLevel: DemandLevel;
  recommendation: string;
  timestamp: string;
}

export interface RecalculatePredictionResponseDTO {
  success: boolean;
  totalServicesProcessed: number;
  predictions: PredictionSummaryDTO[];
  generatedAt: string;
}

// ---------------------------------------------------------------------------
// Notification Schemas & DTO Types (Phase 13)
// ---------------------------------------------------------------------------

export interface UserSubscriptionInput {
  userId: string;
}

export interface NotificationDTO {
  id: string;
  ticketId: string | null;
  userId: string | null;
  channel: NotificationChannel;
  recipient: string;
  message: string;
  status: NotificationStatus;
  read: boolean;
  sentAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
  ticket?: TicketDTO | null;
}

export interface NotificationCreatedPayload {
  notification: NotificationDTO;
}

export const GetNotificationsQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
});

export type GetNotificationsQueryInput = z.infer<typeof GetNotificationsQuerySchema>;

export interface NotificationJobDTO {
  id: string;
  ticketId: string | null;
  ticketNumber: string | null;
  serviceName: string | null;
  userId: string | null;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  maskedRecipient: string | null;
  status: NotificationJobStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date | string;
  providerName: string | null;
  providerMessageId: string | null;
  lastError: string | null;
  sentAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export const GetNotificationJobsQuerySchema = z.object({
  status: z.nativeEnum(NotificationJobStatus).optional(),
  channel: z.nativeEnum(NotificationChannel).optional(),
  limit: z.coerce.number().int().positive().max(100).optional().default(50),
});

export type GetNotificationJobsQueryInput = z.infer<typeof GetNotificationJobsQuerySchema>;
