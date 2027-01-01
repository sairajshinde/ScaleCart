# ScaleCart

High-concurrency e-commerce storefront and flash-sale API built with **React 19 + TypeScript + Vite + Tailwind CSS v4** (`frontend/`) and **Express + TypeScript + MongoDB + optional Redis** (`backend/`).

## Architecture

```mermaid
flowchart LR
    Shopper["Shopper / Admin"]
    FE["Frontend (React 19 + Vite + TS)"]
    API["API (Express + TypeScript)"]
    DB[("MongoDB 7 / Atlas")]
    Cache[("Redis 7 / Upstash TLS (optional)")]

    Shopper --> FE --> API
    API -->|"Atomic stock decrement + rollback"| DB
    API --> Cache
```

## Highlights

- **Oversell Prevention:** Conditional atomic `findOneAndUpdate({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })` with compensation rollback if any subsequent cart line runs out.
- **Idempotent Checkout:** Partial unique index on `idempotencyKey` prevents double-charging on retries.
- **Auth & Tooling:** JWT access + HTTP-only refresh rotation, RBAC (`customer`, `admin`), Swagger UI (`/api-docs`), `/api/health`, idempotent `npm run seed`.

## Demo Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| Customer | `customer@scalecart.io` | `Password123!` |
| Admin | `admin@scalecart.io` | `Password123!` |

## Local Setup

```bash
docker compose up -d mongo redis
cd backend && cp .env.example .env && npm install && npm run seed && npm run dev
cd ../frontend && cp .env.example .env && npm install && npm run dev
```
