# GATIMAAN API Contract

This document defines the HTTP REST and WebSocket API specifications for the GATIMAAN platform.

## Status

> [!NOTE]
> API endpoint contracts will be documented incrementally as endpoints are implemented in Phase 3 through Phase 10.
> Do not invent speculative endpoint specifications prior to their implementation phase.

---

## 1. System Health & Auth Endpoints

### `GET /health`
- **Auth**: Public
- **Response**: `200 OK`
```json
{
  "status": "ok",
  "timestamp": "2026-09-22T18:00:00.000Z",
  "uptime": 120.4,
  "version": "0.1.0"
}
```

### `GET /api/auth/me`
- **Auth**: `requireAuth` (Any authenticated role)
- **Response**: `200 OK`
```json
{
  "authenticated": true,
  "user": {
    "id": "uuid",
    "clerkUserId": "user_xxx",
    "email": "user@example.com",
    "name": "User Name",
    "phone": null,
    "role": "CUSTOMER",
    "createdAt": "2026-09-22T18:00:00.000Z",
    "updatedAt": "2026-09-22T18:00:00.000Z"
  },
  "clerkUserId": "user_xxx"
}
```

---

## 2. Services Endpoints (Phase 4 & Phase 8)

### `GET /api/services`
- **Auth**: Public / Optional `requireAuth`
- **Description**: Returns available services. Non-admin / public requests return only active services (`isActive: true`). Admin requests can optionally supply `includeInactive=true`.
- **Query Params**: `includeInactive` (optional, boolean, default: `false` for public/customer, `true` for admin)
- **Response**: `200 OK` — Array of `ServiceDTO`

### `GET /api/services/:id`
- **Auth**: Public / Optional `requireAuth`
- **Description**: Retrieves single service details by ID.
- **Response**: `200 OK` — `ServiceDTO` | `404 Not Found`

### `GET /api/services/:id/queue`
- **Auth**: Public / Optional `requireAuth`
- **Description**: Retrieves live queue state, waiting count, active counters count, effective duration, and estimated wait time for a service.
- **Response**: `200 OK` — `ServiceEtaResult`
```json
{
  "serviceId": "uuid",
  "waitingCount": 2,
  "activeCountersCount": 1,
  "effectiveDurationSeconds": 900,
  "estimatedWaitSeconds": 1800,
  "demandLevel": "HIGH"
}
```
- **Errors**: `404 Not Found` (Service not found)

### `POST /api/services`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**:
```json
{
  "code": "ADH",
  "name": "Aadhaar Card Services",
  "description": "Aadhaar enrollment and biometric updates",
  "prefix": "A",
  "avgDurationMinutes": 15,
  "priority": 1,
  "isActive": true
}
```
- **Response**: `201 Created` — `ServiceDTO` | `400 Bad Request` | `409 Conflict` (Duplicate code)

### `PATCH /api/services/:id`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**: Partial `UpdateServiceInput`
- **Response**: `200 OK` — `ServiceDTO` | `404 Not Found` | `409 Conflict`

### `PATCH /api/services/:id/status`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**: `{ "isActive": boolean }`
- **Response**: `200 OK` — `ServiceDTO` | `404 Not Found`

---

## 3. Counters & Desks Endpoints (Phase 4)

All counter management endpoints require `ADMIN` role.

### `GET /api/counters`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Response**: `200 OK` — Array of `CounterWithSessionDTO`

### `GET /api/counters/:id`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Response**: `200 OK` — `CounterWithSessionDTO` | `404 Not Found`

### `POST /api/counters`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**:
```json
{
  "counterNumber": 1,
  "name": "Counter 1 (General)",
  "isActive": true
}
```
- **Response**: `201 Created` — `CounterDTO` | `400 Bad Request` | `409 Conflict` (Duplicate number)

### `PATCH /api/counters/:id`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**: Partial `UpdateCounterInput`
- **Response**: `200 OK` — `CounterDTO` | `404 Not Found` | `409 Conflict`

### `PATCH /api/counters/:id/status`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Request Body**: `{ "isActive": boolean }`
- **Response**: `200 OK` — `CounterDTO` | `404 Not Found`

### `POST /api/counters/:id/open`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Opens a desk shift session for the counter tied to the authenticated user.
- **Response**: `200 OK`
```json
{
  "message": "Counter opened successfully",
  "session": {
    "id": "uuid",
    "counterId": "uuid",
    "userId": "uuid",
    "openedAt": "2026-09-22T18:00:00.000Z",
    "endedAt": null,
    "isActive": true,
    "createdAt": "2026-09-22T18:00:00.000Z",
    "updatedAt": "2026-09-22T18:00:00.000Z"
  }
}
```
- **Errors**: `400 Bad Request` (Inactive counter), `409 Conflict` (Already open), `404 Not Found`

### `POST /api/counters/:id/close`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Concludes the active desk shift session for the counter, setting `endedAt` and `isActive: false`.
- **Response**: `200 OK`
```json
{
  "message": "Counter closed successfully",
  "session": {
    "id": "uuid",
    "counterId": "uuid",
    "userId": "uuid",
    "openedAt": "2026-09-22T18:00:00.000Z",
    "endedAt": "2026-09-22T19:00:00.000Z",
    "isActive": false,
    "createdAt": "2026-09-22T18:00:00.000Z",
    "updatedAt": "2026-09-22T19:00:00.000Z"
  }
}
```
- **Errors**: `409 Conflict` (No active open session), `404 Not Found`

---

## 4. Queue & Ticket Engine Endpoints (Phase 6)

Service create/update requests accept optional `requiredDocuments` (newline-separated text), `visitLocation`, and `serviceHours`. Service responses include these fields; administrators maintain the information shown to citizens before ticket issuance.

### Appointments

- `GET /api/appointment-slots?serviceId=<uuid>` lists future slots and remaining capacity.
- `POST /api/appointment-slots` requires ADMIN; accepts `serviceId`, UTC `startsAt` and `endsAt`, and positive `capacity`.
- `POST /api/appointments` requires a signed-in citizen and `{ "slotId": "uuid" }`. It reserves capacity and queues a confirmation email.
- `GET /api/appointments` lists the signed-in user's bookings.
- `POST /api/appointments/:id/cancel` cancels an owned booking before check-in.
- `POST /api/appointments/:id/reschedule` requires the owner and `{ "slotId": "uuid" }`; it moves an upcoming booking to another available slot of the same service.
- `POST /api/appointments/:id/check-in` creates a normal queue ticket for the owner, from 15 minutes before the slot until 15 minutes after its end. Checked-in appointments and walk-ins use the same priority/FIFO queue.
- `GET /api/admin/appointment-slots?serviceId=<uuid>` and `GET /api/admin/appointment-slots/:id/appointments` show slots and booking statuses to staff. `PATCH /api/appointment-slots/:id` lets an admin open or close a future slot or update its capacity without invalidating existing bookings.

An email reminder is scheduled 24 hours before the slot when the booking is made earlier than that. Pending emails for an old booking are invalidated on cancellation or rescheduling. Unchecked-in bookings become `NO_SHOW` after the 15-minute grace period while the server is running. Slots use explicit timestamps.

### `POST /api/tickets/issue`
- **Auth**: Authenticated (`requireAuth`)
- **Description**: Issues a sequential, race-free token for the specified active service.
- **Request Body**:
```json
{
  "serviceId": "uuid"
}
```
- Citizen-issued tickets always have normal priority. Higher priority cannot be requested in this endpoint.
- **Response**: `201 Created` — `TicketDTO`
- **Errors**: `401 Unauthorized` (Authentication required), `400 Bad Request` (Inactive service or invalid payload), `404 Not Found` (Nonexistent service)

### `GET /api/tickets/:id`
- **Auth**: Authenticated ticket owner, ADMIN, or OPERATOR.
- **Description**: Fetches ticket status and details by UUID or ticket number.
- **Response**: `200 OK` — `TicketDTO`
- **Errors**: `401 Unauthorized`, `403 Forbidden`, `404 Not Found`

### `GET /api/tickets/:id/position`
- **Auth**: Authenticated ticket owner, ADMIN, or OPERATOR.
- **Description**: Computes real-time dynamic queue position and tickets ahead count.
- **Response**: `200 OK` — `QueuePositionDTO`
```json
{
  "ticketId": "uuid",
  "ticketNumber": "A001",
  "serviceId": "uuid",
  "serviceName": "Aadhaar Card Services",
  "status": "WAITING",
  "position": 1,
  "aheadCount": 0,
  "estimatedWaitSeconds": 0,
  "issuedAt": "2026-09-23T10:00:00.000Z"
}
```
- **Errors**: `401 Unauthorized`, `403 Forbidden`, `404 Not Found`

### `POST /api/tickets/call-next`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Atomically dequeues the next waiting ticket (`SELECT ... FOR UPDATE SKIP LOCKED`) and assigns it to the operator's active desk session.
- **Request Body**:
```json
{
  "counterId": "uuid",
  "serviceId": "uuid" // optional, defaults to all waiting tickets
}
```
- **Response**: `200 OK`
```json
{
  "message": "Ticket A001 called to counter",
  "ticket": { ... }
}
```
- **Errors**: `400 Bad Request` (Inactive counter), `409 Conflict` (No active operator session or desk already has active ticket)

### `POST /api/tickets/:id/serve`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Transitions ticket from `CALLED` to `SERVING`.
- **Request Body**: `{ "counterId": "uuid" }`
- **Response**: `200 OK` — `{ "message": "Serving ticket A001", "ticket": TicketDTO }`
- **Errors**: `409 Conflict` (Not in CALLED state or wrong counter)

### `POST /api/tickets/:id/complete`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Transitions ticket from `SERVING` to `COMPLETED`.
- **Request Body**: `{ "counterId": "uuid" }`
- **Response**: `200 OK` — `{ "message": "Ticket A001 completed successfully", "ticket": TicketDTO }`
- **Errors**: `409 Conflict` (Not in SERVING state or wrong counter)

### `POST /api/tickets/:id/skip`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Transitions ticket from `CALLED` to `NO_SHOW`.
- **Request Body**: `{ "counterId": "uuid" }`
- **Response**: `200 OK` — `{ "message": "Ticket A001 marked as no-show / skipped", "ticket": TicketDTO }`
- **Errors**: `409 Conflict` (Not in CALLED state or wrong counter)

### `POST /api/tickets/:id/cancel`
- **Auth**: Authenticated ticket owner, ADMIN, or OPERATOR.
- **Description**: Transitions ticket from `WAITING` or `CALLED` to `CANCELLED`.
- **Response**: `200 OK` — `{ "message": "Ticket A001 cancelled successfully", "ticket": TicketDTO }`
- **Errors**: `401 Unauthorized`, `403 Forbidden`, `409 Conflict` (Not in WAITING or CALLED state), `404 Not Found`

---

## 5. IoT Footfall Ingestion Endpoints (Phase 11)

All IoT hardware ingestion endpoints require device authentication via headers:
- `x-device-id`: Unique alphanumeric device identifier (e.g., `GATE-01`)
- `x-device-key`: Secret API key provisioned for the device

### `POST /api/iot/footfall`
- **Auth**: `requireDeviceAuth` (`x-device-id`, `x-device-key`)
- **Description**: Ingests a single footfall event from an authorized gate controller or kiosk. Idempotent: duplicate `(deviceId, clientEventId)` submissions return `200 OK` with `isDuplicate: true` and avoid duplicate state mutations or broadcasts.
- **Request Body**:
```json
{
  "clientEventId": "evt-1727230000000-abcd",
  "eventType": "IN", // "IN" | "OUT" | "SCAN"
  "occurredAt": "2026-09-25T10:00:00.000Z", // optional, defaults to server now
  "metadata": { "sensor": "optical_beam_a" } // optional JSON
}
```
- **Response**: `201 Created` (or `200 OK` for duplicate)
```json
{
  "success": true,
  "eventId": "uuid",
  "clientEventId": "evt-1727230000000-abcd",
  "eventType": "IN",
  "currentOccupancy": 42,
  "isDuplicate": false,
  "processedAt": "2026-09-25T10:00:00.100Z"
}
```
- **Errors**: `401 Unauthorized` (Missing or invalid device credentials), `403 Forbidden` (Deactivated device), `400 Bad Request` (Validation error)

### `POST /api/iot/footfall/batch`
- **Auth**: `requireDeviceAuth` (`x-device-id`, `x-device-key`)
- **Description**: Ingests a batch of offline-buffered footfall events from a reconnected IoT gate. Deduplicates existing records.
- **Request Body**:
```json
{
  "events": [
    {
      "clientEventId": "evt-1",
      "eventType": "IN",
      "occurredAt": "2026-09-25T09:50:00.000Z"
    },
    {
      "clientEventId": "evt-2",
      "eventType": "OUT",
      "occurredAt": "2026-09-25T09:52:00.000Z"
    }
  ]
}
```
- **Response**: `200 OK`
```json
{
  "success": true,
  "totalReceived": 2,
  "inserted": 2,
  "duplicates": 0,
  "currentOccupancy": 41
}
```

---

## 6. Footfall Telemetry & Analytics Endpoints (Phase 11)

All telemetry endpoints require `ADMIN` role.

### `GET /api/footfall/current`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Returns live occupancy and today's footfall summary metrics.
- **Response**: `200 OK`
```json
{
  "currentOccupancy": 41,
  "todayCountIn": 128,
  "todayCountOut": 87,
  "peakOccupancyToday": 65,
  "lastEventAt": "2026-09-25T09:52:00.000Z"
}
```

### `GET /api/footfall/snapshots`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Retrieves historical hourly footfall snapshots for analytics.
- **Query Params**: `date` (optional, `YYYY-MM-DD`)
- **Response**: `200 OK` — Array of `FootfallSnapshotDTO`

### `GET /api/footfall/events`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Retrieves the most recent live footfall events with associated device details.
- **Query Params**: `limit` (optional, integer, default `25`, max `100`)
- **Response**: `200 OK` — Array of `FootfallEventWithDeviceDTO`

### `GET /api/footfall/devices`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Lists registered hardware IoT devices and their current operational status.
- **Response**: `200 OK` — Array of `DeviceDTO`

### `POST /api/footfall/snapshots/generate`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Manually triggers creation/update of an hourly footfall snapshot.
- **Request Body**: `{ "date": "2026-09-25T10:00:00.000Z" }` (optional)
- **Response**: `201 Created` — `FootfallSnapshotDTO`

---

## 7. Prediction Engine Endpoints (Phase 12)

All prediction endpoints require `ADMIN` role.

### `GET /api/prediction/current`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Returns live queue wait time predictions, forecasted next-hour footfall, demand congestion tiers, and operational recommendations for all active services.
- **Response**: `200 OK` — Array of `PredictionSummaryDTO`
```json
[
  {
    "serviceId": "3c1d2334-08df-4493-9793-9017ddc095f9",
    "serviceName": "Aadhaar Enrollment / Update Assistance",
    "serviceCode": "AAD",
    "waitingCount": 4,
    "activeCountersCount": 2,
    "forecastedFootfallNextHour": 18,
    "predictedWaitSeconds": 480,
    "demandLevel": "LOW",
    "recommendation": "Normal operating capacity. Service queue is flowing smoothly.",
    "timestamp": "2026-09-25T10:00:00.000Z"
  }
]
```

### `GET /api/prediction/snapshots`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Retrieves historical prediction snapshots for analytics and auditing.
- **Query Params**:
  - `date` (optional, `YYYY-MM-DD`)
  - `serviceId` (optional, UUID)
- **Response**: `200 OK` — Array of `PredictionSnapshotDTO`

### `POST /api/prediction/recalculate`
- **Auth**: `requireAuth`, `requireRole(UserRole.ADMIN)`
- **Description**: Triggers an on-demand recalculation of predictions across all active services, persists new `PredictionSnapshot` records, and broadcasts `prediction.updated` events over Socket.IO.
- **Response**: `200 OK` — `RecalculatePredictionResponseDTO`
```json
{
  "success": true,
  "totalServicesProcessed": 10,
  "predictions": [ ... ],
  "generatedAt": "2026-09-25T10:00:00.000Z"
}
```

---

## 8. Realtime & Socket.IO Subscriptions (Phase 7, Phase 11 & Phase 12)

Socket.IO server operates on the unified HTTP server (`ws://` / `http://` transport with polling fallback).
Private subscriptions use a Clerk session token in the Socket.IO `auth.token` handshake. Ticket rooms require the owner or staff; user notification rooms require the matching Clerk user; footfall and prediction rooms require ADMIN. Queue and service catalog rooms remain public.

### Client Subscription Events (Emitted by Client)

#### 1. `ticket:subscribe` / `ticket:unsubscribe`
- **Payload**: `{ "ticketId": "uuid" }`
- **Room**: `ticket:<ticketId>`
- **Acknowledgment Callback**: `(ack: { success: boolean, room: string, message?: string }) => void`

#### 2. `queue:subscribe` / `queue:unsubscribe`
- **Payload**: `{ "serviceId": "uuid" }`
- **Room**: `queue:<serviceId>`
- **Acknowledgment Callback**: `(ack: { success: boolean, room: string, message?: string }) => void`

#### 3. `footfall:subscribe` / `footfall:unsubscribe`
- **Payload**: `{}`
- **Room**: `footfall`
- **Acknowledgment Callback**: `(ack: { success: boolean, room: string, message?: string }) => void`

#### 4. `prediction:subscribe` / `prediction:unsubscribe`
- **Payload**: `{}`
- **Room**: `prediction`
- **Acknowledgment Callback**: `(ack: { success: boolean, room: string, message?: string }) => void`

---

### Realtime Broadcast Events (Emitted by Server)

#### 1. `ticket.updated`
- **Target Room**: `ticket:<ticketId>`
- **Trigger**: Ticket issued, called, served, completed, skipped, or cancelled.
- **Payload**:
```json
{
  "ticket": {
    "id": "uuid",
    "ticketNumber": "A001",
    "serviceId": "uuid",
    "counterId": "uuid",
    "userId": "uuid",
    "status": "CALLED",
    "priority": 1,
    "qrCode": null,
    "issuedAt": "2026-09-23T10:00:00.000Z",
    "calledAt": "2026-09-23T10:05:00.000Z",
    "servedAt": null,
    "completedAt": null,
    "cancelledAt": null,
    "estimatedWaitSeconds": null,
    "service": { ... },
    "counter": { ... }
  },
  "action": "CALLED" // "ISSUED" | "CALLED" | "SERVING" | "COMPLETED" | "SKIPPED" | "CANCELLED"
}
```

#### 2. `queue.updated`
- **Target Room**: `queue:<serviceId>`
- **Trigger**: Any ticket lifecycle state change for the given service.
- **Payload**:
```json
{
  "serviceId": "uuid",
  "waitingCount": 3,
  "activeCountersCount": 2,
  "timestamp": "2026-09-23T10:05:00.000Z"
}
```

#### 3. `footfall.updated`
- **Target Room**: `footfall`
- **Trigger**: Gate sensor entry / exit / scan events.
- **Payload**:
```json
{
  "eventType": "IN",
  "gateId": "gate-north-01",
  "currentOccupancy": 42,
  "timestamp": "2026-09-23T10:05:00.000Z"
}
```

#### 4. `prediction.updated`
- **Target Room**: `prediction`
- **Trigger**: Queue prediction recalculations.
- **Payload**:
```json
{
  "serviceId": "uuid",
  "predictedWaitSeconds": 300,
  "demandLevel": "MEDIUM",
  "timestamp": "2026-09-23T10:05:00.000Z"
}
```

#### 5. `notification.created`
- **Target Room**: `user:<userId>` / `ticket:<ticketId>`
- **Trigger**: New in-app notification generated (turn called, approaching threshold, ticket completed).
- **Payload**:
```json
{
  "notification": {
    "id": "uuid",
    "ticketId": "uuid",
    "userId": "uuid",
    "channel": "WEB_PUSH",
    "recipient": "in-app",
    "message": "Your token A014 is now being served. Please proceed to Counter 3.",
    "status": "SENT",
    "read": false,
    "sentAt": "2026-09-23T10:05:00.000Z",
    "createdAt": "2026-09-23T10:05:00.000Z",
    "updatedAt": "2026-09-23T10:05:00.000Z"
  }
}
```

---

## Notifications Module API (§13)

### `GET /api/notifications`
- **Auth**: `requireAuth`
- **Description**: Returns notification feed for the current authenticated user in newest-first order.
- **Query Params**:
  - `limit` (integer, default `50`)
  - `unreadOnly` (boolean, optional)
- **Response**: `200 OK` — `NotificationDTO[]`

### `PATCH /api/notifications/:id/read`
- **Auth**: `requireAuth`
- **Description**: Marks a specific notification as read.
- **Response**: `200 OK` — `NotificationDTO`
- **Errors**: `404 Not Found` (Notification does not exist or belong to user)

### `POST /api/notifications/read-all`
- **Auth**: `requireAuth`
- **Description**: Marks all unread notifications for current authenticated user as read.
- **Response**: `200 OK` — `{ "success": true, "count": number }`

### `GET /api/admin/notifications/jobs`
- **Auth**: `requireAuth`, `requireRole([UserRole.ADMIN, UserRole.OPERATOR])`
- **Description**: Lists email notification delivery jobs with masked recipient contact details for staff visibility into delivery status and failures. SMS delivery is disabled.
- **Query Params**:
  - `status` (`PENDING` | `PROCESSING` | `SENT` | `FAILED`, optional)
  - `channel` (`SMS` | `EMAIL`, optional)
  - `limit` (integer, default `50`, max `100`)
- **Response**: `200 OK` — `NotificationJobDTO[]`

### `POST /api/admin/notifications/jobs/:id/retry`
- **Auth**: `requireAuth`, `requireRole([UserRole.ADMIN, UserRole.OPERATOR])`
- **Description**: Resets a `FAILED` notification delivery job to `PENDING` and immediately attempts delivery.
- **Response**: `200 OK` — `NotificationJobDTO`
- **Errors**: `404 Not Found` (Job not found), `409 Conflict` (Job is not failed or recipient is missing)


