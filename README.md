# TableFlow — Multi-Tenant Restaurant Management SaaS

A multi-tenant restaurant management SaaS platform built as a TypeScript modular monolith. Multiple restaurants share a single application and PostgreSQL database while maintaining strict tenant-level data isolation across menus, tables, staff, orders, and payments.

## 1. Project Overview

Each restaurant onboarded onto the platform operates three core interfaces:

1. **Customer Interface (`/customer`, `/r/:restaurantSlug`)** — Diners scan a table QR code, browse the digital menu, place orders, track preparation progress, and choose from restaurant-enabled payment methods.
2. **Admin Dashboard (`/admin`)** — Restaurant owners and managers configure menus, tables, staff accounts, taxes, payment options, and oversee order & payment verification workflows.
3. **Kitchen Display System (`/kitchen`)** — Kitchen staff monitor incoming tickets, item quantities, and preparation notes, updating order preparation statuses independently of payment statuses.

> **Current Milestone:** Phase 1 establishes the monorepo, PostgreSQL + Prisma multi-tenant schema, idempotent seed data, Express API foundation (`GET /api/health`), and React + Tailwind frontend shell.

---

## 2. Technology Stack

### Frontend (`apps/web`)

- React 19 + TypeScript
- Vite 7
- Tailwind CSS v4 (`@tailwindcss/vite`)
- React Router DOM v7
- Lucide React icons

### Backend (`apps/api`)

- Node.js + Express.js
- TypeScript (`NodeNext` ESM)
- Zod (environment & request validation)
- Helmet + CORS

### Database & Shared Package

- PostgreSQL 16
- Prisma ORM v6 (`prisma` & `@prisma/client`)
- Shared workspace package (`packages/shared`) for enums, constants, and DTO types

### Development Tooling

- npm workspaces
- ESLint 9 + `typescript-eslint`
- Prettier
- `tsx` & `concurrently`

---

## 3. Architecture Overview

- **Modular Monolith:** Single deployable backend (`apps/api`), single frontend SPA (`apps/web`), and one shared types/constants package (`packages/shared`). No microservices, Redis, Kafka, or unnecessary infrastructure.
- **Shared Database, Strict Tenant Isolation:**
  - Every restaurant-owned table (`restaurant_settings`, `staff`, `tables`, `menu_categories`, `menu_items`, `orders`, `order_items`, `payments`) carries `restaurant_id`.
  - Composite unique constraints (`(restaurant_id, id)`) paired with composite foreign keys prevent cross-tenant references at the PostgreSQL engine level (e.g., an order in Restaurant A cannot reference a table in Restaurant B; a menu item in Restaurant A cannot reference a category in Restaurant B; a payment in Restaurant A cannot be verified by staff from Restaurant B).
  - Table numbers, category names, staff emails, and order numbers are uniquely scoped per restaurant.
- **Independent Order & Payment Workflows:** `Order.orderStatus` (`NEW`, `ACCEPTED`, `PREPARING`, `READY`, `SERVED`, `CANCELLED`) and `Order.paymentStatus` (`PENDING`, `PAID`, `FAILED`, `REFUNDED`) remain completely separate. Payment options (`PAY_AT_COUNTER`, `CASH_AT_TABLE`, `UPI`) are configurable per restaurant via `RestaurantSettings`.
- **Financial Precision:** All monetary values and percentages use PostgreSQL `DECIMAL` (`@db.Decimal(10, 2)` / `@db.Decimal(5, 2)`) rather than floating-point numbers, enforced with database `CHECK` constraints.

---

## 4. Project Folder Structure

```text
Digital_restro/
├── apps/
│   ├── api/
│   │   ├── src/
│   │   │   ├── config/          # Validated env config & PrismaClient singleton
│   │   │   ├── middleware/      # Error handler, request logger, Zod validator
│   │   │   ├── modules/         # Feature modules (health check in Phase 1)
│   │   │   ├── types/           # TenantContext placeholder for Phase 2 auth
│   │   │   ├── utils/           # AppError & asyncHandler helpers
│   │   │   ├── app.ts           # Express app setup
│   │   │   └── server.ts        # HTTP server & graceful shutdown
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   └── web/
│       ├── src/
│       │   ├── components/      # Shared UI components (HealthBadge, PlaceholderNotice)
│       │   ├── hooks/           # Custom hooks (useApiHealth)
│       │   ├── layouts/         # AppShell navigation & layout
│       │   ├── pages/           # Home, Customer, Admin, Kitchen, NotFound placeholders
│       │   ├── services/        # API client services
│       │   ├── types/           # Frontend-local types
│       │   ├── utils/           # Formatting & class helpers
│       │   ├── App.tsx
│       │   ├── index.css        # Warm restaurant theme tokens
│       │   └── main.tsx
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       └── vite.config.ts
│
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── constants/       # Route paths & enum labels
│       │   ├── enums/           # StaffRole, OrderStatus, PaymentStatus, PaymentMethod
│       │   ├── types/           # Shared DTO & API response interfaces
│       │   └── index.ts
│       ├── package.json
│       └── tsconfig.json
│
├── prisma/
│   ├── migrations/              # Versioned SQL migrations + CHECK constraints
│   ├── schema.prisma            # Multi-tenant PostgreSQL schema
│   └── seed.ts                  # Idempotent sample data for two restaurants
│
├── .env.example
├── .gitignore
├── .prettierignore
├── .prettierrc
├── eslint.config.mjs
├── package.json
├── tsconfig.base.json
└── README.md
```

---

## 5. Prerequisites

- **Node.js** v20+ (tested on Node.js v24.14.0)
- **npm** v10+ (tested on npm 11.9.0)
- **PostgreSQL** 15+ (tested on PostgreSQL 16.15)
- **Git**

---

## 6. Installation Instructions

```bash
# 1. Clone the repository and enter the project directory
cd Digital_restro

# 2. Install all workspace dependencies
npm install

# 3. Build the shared package and apps
npm run build
```

---

## 7. PostgreSQL Setup Instructions

1. Ensure PostgreSQL is installed and running on `localhost:5432`.
2. Ensure your PostgreSQL user (e.g., `postgres`) has permission to create databases (`CREATEDB`), or create the database manually:
   ```sql
   CREATE DATABASE restaurant_saas;
   ```

---

## 8. Environment Variable Configuration

Copy `.env.example` to `.env` at the monorepo root:

```bash
cp .env.example .env
```

Update `.env` with your local values (never commit `.env` to Git):

```env
DATABASE_URL="postgresql://postgres:your_password@localhost:5432/restaurant_saas?schema=public"
PORT=4000
CLIENT_URL="http://localhost:5173"
NODE_ENV="development"
VITE_API_URL="http://localhost:4000"
```

---

## 9. Prisma Migration Commands

```bash
# Generate Prisma Client from prisma/schema.prisma
npm run prisma:generate

# Create and apply migrations during development
npm run prisma:migrate

# Apply existing migrations in non-interactive / production environments
npm run prisma:migrate:deploy
```

---

## 10. Database Seeding Commands

Run the idempotent seed script (safe to run multiple times without creating duplicates):

```bash
npm run prisma:seed
```

This seeds two independent tenant restaurants:

- **Bistro Gusto (`bistro-gusto`)**: 5 tables (`01`–`05`), 3 categories, 8 menu items, 4 staff (`OWNER`, `ADMIN`, `KITCHEN`, `WAITER`), Pay at Counter + Cash at Table + UPI enabled, 5% tax enabled, service charge disabled.
- **Spice Villa (`spice-villa`)**: 5 tables (`01`–`05`), 3 categories, 9 menu items, 4 staff (`OWNER`, `ADMIN`, `KITCHEN`, `WAITER`), Pay at Counter + Cash at Table enabled, UPI disabled, 5% tax + 5% service charge enabled.

**Development-only seed staff password:** `DevPassword123!` (stored salted & hashed via `crypto.scryptSync`; never use in production).

---

## 11. Frontend Development Command

Start only the React + Vite frontend (`http://localhost:5173`):

```bash
npm run dev:web
```

---

## 12. Backend Development Command

Start only the Express + TypeScript API (`http://localhost:4000`, health endpoint at `GET http://localhost:4000/api/health`):

```bash
npm run dev:api
```

Or run both frontend and backend concurrently from the root:

```bash
npm run dev
```

---

## 13. Inspecting the Database with Prisma Studio

Launch Prisma Studio to browse tables, records, and relationships visually:

```bash
npm run prisma:studio
```

---

## Additional Verification Scripts

```bash
npm run build         # Build shared, api, and web workspaces
npm run typecheck     # TypeScript type checking across all workspaces
npm run lint          # Run ESLint across the repository
npm run format        # Format files with Prettier
npm run format:check  # Verify formatting
```
