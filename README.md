# GATIMAAN (गतिमान)

GATIMAAN is an IoT-enabled queue-management platform for citizen-service centres. It provides digital ticket issuance, live queue tracking, operator counter workflows, administrative dashboards, footfall ingestion, notifications, and deterministic wait-time predictions.

## Current stack

| Layer | Technology |
| --- | --- |
| Web | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4 |
| API | Node.js, Express 5, TypeScript, Socket.IO |
| Database | Existing Supabase PostgreSQL database |
| ORM | Drizzle ORM with a shared `pg` connection pool |
| Authentication | Clerk for Next.js and Express |
| Shared contracts | `@gatimaan/shared` TypeScript package |
| Tooling | npm workspaces, ESLint 9, TypeScript, Node test runner with TSX |

The application is a modular monolith. The API, realtime server, business services, and database access run as one backend process. Supabase is used only as hosted PostgreSQL; Supabase Auth and Supabase Realtime are not used.

## Migration changes

- Replaced the Vite frontend runtime with Next.js App Router.
- Retained React 19 and Tailwind CSS v4.
- Replaced Prisma with Drizzle ORM throughout the API, middleware, services, and tests.
- Removed the Prisma schema, generated client, migration folder, seed script, configuration, dependencies, and npm commands.
- Kept the existing Supabase PostgreSQL database and data unchanged.
- Replaced `VITE_*` browser variables with `NEXT_PUBLIC_*` variables.
- Removed Prettier; ESLint is the repository's only linting and automatic-fix tool.

No database migration or provider migration is part of these application-stack changes.

## Repository structure

```text
GATIMAAN/
├── apps/
│   ├── api/
│   │   ├── drizzle.config.ts       # Drizzle Kit configuration
│   │   ├── scripts/                # Development utilities
│   │   └── src/
│   │       ├── db/                 # Drizzle schema and database client
│   │       ├── middleware/         # Authentication, device auth, errors
│   │       ├── routes/             # Express HTTP routes
│   │       ├── services/           # Queue and business logic
│   │       ├── realtime/           # Socket.IO server
│   │       └── __tests__/          # Unit and integration tests
│   └── web/
│       ├── next.config.ts
│       └── src/
│           ├── app/                # Next.js App Router entry points
│           ├── components/
│           ├── hooks/
│           ├── legacy-pages/       # Existing screens mounted by Next.js
│           └── lib/
├── packages/
│   └── shared/                     # Shared DTOs, enums, schemas, constants
├── docs/                            # Architecture and API documentation
├── firmware/                        # ESP32 gate controller
└── tools/                           # Simulation and load-testing tools
```

## Local setup

### 1. Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- Access to the existing Supabase PostgreSQL project
- A Clerk application with publishable and secret keys

Check the installed versions:

```bash
node --version
npm --version
```

### 2. Install dependencies

```bash
git clone <repository-url>
cd GATIMAAN
npm install
```

This installs every workspace dependency. There is no Prisma generation or post-install step.

### 3. Configure the API

Create the API environment file:

```bash
cp apps/api/.env.example apps/api/.env
```

Set the following values in `apps/api/.env`:

```env
PORT=8000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000

# Supabase pooled PostgreSQL connection string
DATABASE_URL=postgresql://USER:PASSWORD@HOST:PORT/DATABASE

# Clerk backend secret
CLERK_SECRET_KEY=sk_test_replace_me
```

Use the Supabase pooled application connection for `DATABASE_URL`. Do not commit the completed `.env` file.

### 4. Configure the web application

Create the Next.js local environment file:

```bash
cp apps/web/.env.example apps/web/.env.local
```

Set the following values in `apps/web/.env.local`:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_replace_me
```

Variables beginning with `NEXT_PUBLIC_` are included in the browser bundle. Never place a Clerk secret or database URL in them.

### 5. Configure Clerk roles

The application recognizes these roles:

- `CUSTOMER`
- `OPERATOR`
- `ADMIN`

Administrative and operator accounts must have the appropriate role in Clerk `publicMetadata`. The backend verifies Clerk sessions and synchronizes the application user record in PostgreSQL.

### 6. Verify the Drizzle schema mapping

The repository assumes that the existing GATIMAAN schema is already deployed in Supabase. The canonical application mapping is [apps/api/src/db/schema.ts](apps/api/src/db/schema.ts).

Check the Drizzle configuration without modifying the database:

```bash
npm run db:check
```

Useful database commands:

```bash
# Generate migration files for a future reviewed schema change.
# This does not apply them to Supabase.
npm run db:generate

# Open Drizzle Studio using DATABASE_URL.
npm run db:studio -w @gatimaan/api
```

Do not generate or apply a migration merely to complete the stack migration. Any database migration requires a separate review and explicit approval.

### 7. Start development servers

Start the API and web application together:

```bash
npm run dev
```

Or start them separately:

```bash
npm run dev:api
npm run dev:web
```

Local endpoints:

- Web: `http://localhost:3000`
- API: `http://localhost:8000`
- Health check: `http://localhost:8000/health`

Verify the API:

```bash
curl http://localhost:8000/health
```

Expected response shape:

```json
{
  "status": "ok",
  "timestamp": "2026-09-30T12:00:00.000Z",
  "uptime": 10,
  "version": "0.1.0"
}
```

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the API and Next.js development servers |
| `npm run dev:api` | Run only the API with TSX watch mode |
| `npm run dev:web` | Run only Next.js with Webpack |
| `npm run lint` | Run ESLint across the repository |
| `npm run lint:fix` | Apply safe ESLint fixes |
| `npm run typecheck` | Type-check every workspace |
| `npm test` | Run workspace test suites |
| `npm run build` | Build all workspaces for production |
| `npm run db:check` | Validate the Drizzle configuration |
| `npm run db:generate` | Generate, but not apply, reviewed Drizzle migrations |

### Testing warning

The API integration tests create and delete test records using the configured `DATABASE_URL`. Run the full test suite only against a development or dedicated test Supabase database—never against production.

For non-database verification, run the API unit tests directly:

```bash
npx tsx --test \
  apps/api/src/__tests__/eta.test.ts \
  apps/api/src/__tests__/health.test.ts
```

## Production build

Build all workspaces:

```bash
npm run lint
npm run typecheck
npm run build
```

Start the compiled applications in separate processes:

```bash
npm run start -w @gatimaan/api
npm run start -w @gatimaan/web
```

The API listens on `PORT`. Next.js uses port `3000` by default unless a different port is supplied by the hosting platform.

## Production environment

| Variable | Service | Description |
| --- | --- | --- |
| `DATABASE_URL` | API | Supabase PostgreSQL pooled connection |
| `CLERK_SECRET_KEY` | API | Clerk server-side secret |
| `CORS_ORIGIN` | API | Allowed Next.js origin; multiple values may be comma-separated |
| `PORT` | API | API listening port |
| `NEXT_PUBLIC_API_BASE_URL` | Web | Public API and Socket.IO base URL |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Web | Clerk browser publishable key |

Recommended deployment order:

1. Confirm that the existing Supabase schema and backups are healthy.
2. Deploy the API with its server-side environment variables.
3. Verify `GET /health`.
4. Deploy Next.js with its public environment variables.
5. Verify authentication, ticket issuance, queue transitions, and Socket.IO updates.

## Architecture rules

- Routes validate HTTP input and delegate to services.
- Services contain business logic and do not access Express request or response objects.
- Services use the shared Drizzle client; routes do not query the database directly.
- Shared enums, schemas, and DTOs live in `packages/shared`.
- Cross-module side effects use the in-process event bus.
- Queue prediction remains deterministic TypeScript with no ML or LLM dependency.
- The Supabase database is not recreated or migrated as part of the framework migration.

Detailed references:

- [Architecture](docs/architecture.md)
- [API contract](docs/api-contract.md)
- [Database schema](docs/db-schema.md)
- [Phase status](docs/phase-status.md)

## Troubleshooting

| Problem | Check |
| --- | --- |
| API fails during startup | Confirm `DATABASE_URL` is present and the Supabase project is reachable |
| Browser requests are blocked | Confirm `CORS_ORIGIN` matches the exact Next.js origin |
| Admin routes redirect to sign-in | Confirm Clerk keys and the user's `publicMetadata.role` |
| Realtime queue updates fail | Confirm `NEXT_PUBLIC_API_BASE_URL` and Socket.IO connectivity |
| Deep links return 404 after deployment | Deploy with `next start` or a native Next.js host rather than as static files |
| Drizzle Studio cannot connect | Load `DATABASE_URL` in the API environment before starting Studio |

## Security

- Never commit `.env`, `.env.local`, database credentials, Clerk secrets, device keys, or access tokens.
- Never expose `DATABASE_URL` or `CLERK_SECRET_KEY` through `NEXT_PUBLIC_*` variables.
- Keep authorization checks on the server; browser route guards are only a user-experience layer.
- Use separate development/test and production databases for destructive integration testing.
