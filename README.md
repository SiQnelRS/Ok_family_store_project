# OK Family Store

OK Family Store is a local retail storefront for individual products and limited-stock bundles. It includes a customer account, cart, pickup or local delivery, reserved orders, Stripe Checkout in test mode, and an owner dashboard.

The project is a Node.js 24 and TypeScript monorepo with npm workspaces. Next.js serves the storefront and private dashboard; a NestJS API gateway connects the Auth, Catalog, and Commerce services. PostgreSQL 17 stores the data through Prisma.

## Prerequisites

- Node.js 24 and npm
- Docker with Docker Compose, or a PostgreSQL 17 instance
- Free local ports: 3000, 4000–4003, and 55432 when using the included database container

On Windows PowerShell, use `npm.cmd` instead of `npm` if script execution prevents `npm.ps1` from running. The commands below use `npm.cmd`; use `npm` on other platforms.

## Run locally

From the repository root:

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run infra:up
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run db:seed
npm.cmd run build
npm.cmd run admin:create
npm.cmd run dev
```

Copy `.env.example` only during initial setup so you do not overwrite your own `.env`. If PostgreSQL is still starting, wait for `docker compose ps` to report it healthy before retrying `db:deploy`. The development command starts the frontend and four backend processes with change detection. Open [http://localhost:3000](http://localhost:3000); stop the processes with `Ctrl+C`.

`db:seed` adds three explicitly marked sample products and does not reset existing stock. Sample images are served from `apps/frontend/public/images/`. The seed refuses to run with `NODE_ENV=production`.

| Service | Local address | Responsibility |
| --- | --- | --- |
| Frontend | `http://localhost:3000` | Storefront and owner dashboard |
| API gateway | `http://127.0.0.1:4000` | Public API and service routing |
| Auth | `http://127.0.0.1:4001` | Customer and owner sessions |
| Catalog | `http://127.0.0.1:4002` | Products, stock, and uploaded images |
| Commerce | `http://127.0.0.1:4003` | Cart, orders, delivery, and payments |
| PostgreSQL | `127.0.0.1:55432` | Development database |

## Main workflows

Customers register and sign in at `/cuenta`. They can change their name and password, manage delivery addresses, and see their orders. Changing a password revokes their existing sessions. Password recovery and email verification are not implemented.

At `/carrito`, customers choose store pickup or local delivery. Commerce calculates prices and stock on the server and reserves available items for 15 minutes when an order is placed. Pickup has no delivery fee. Delivery coverage and real rates still require a business decision. Once available, configure `LOCAL_DELIVERY_RATES_JSON` in Commerce as a JSON map of five-digit postal codes to fees in MXN cents, then restart Commerce. An empty value means rates are pending.

Create the owner account with `npm.cmd run admin:create`. Its generated local credentials are stored in the private `.env.admin.local` file. Sign in at [http://localhost:3000/admin](http://localhost:3000/admin) to manage products, photos, stock, customers, and orders. Uploaded photos are stored in `.data/uploads/`; back up this directory together with PostgreSQL. See the [owner guide](apps/frontend/admin-guide.md).

Stripe Checkout is available for reserved orders when test credentials and a webhook listener are configured. See the [Stripe guide](stripe-guide.md) for setup and payment tests. Do not use sample products or stock for real purchases.

## Useful commands

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run test:database
npm.cmd run test:admin
npm.cmd run test:customers
npm.cmd run test:account
npm.cmd run test:shop
npm.cmd run test:payments
```

Build before running the Node-based tests because they import compiled modules. Integration tests require a running PostgreSQL database with migrations applied. The CI workflow runs the database, seed, build, checks, and tests.

| Command | Purpose |
| --- | --- |
| `npm.cmd run db:generate` | Regenerate the Prisma client after a schema change |
| `npm.cmd run db:validate` | Validate the Prisma schema |
| `npm.cmd run db:migrate -- --name change_name` | Create and apply a development migration |
| `npm.cmd run db:deploy` | Apply versioned migrations |
| `npm.cmd run db:seed` | Add sample products without resetting existing records |
| `npm.cmd run db:studio` | Inspect development data |
| `npm.cmd run infra:down` | Stop the local database container while retaining its volume |

The API gateway exposes `GET /api/health`, `GET /api/ready`, `GET /api/products`, and `GET /api/products/:slug`. Product listing supports `q`, `category`, `type` (`PRODUCTO` or `LOTE`), `page`, and `pageSize` (1–48).

## Docker deployment

The [Docker Compose guide](deploy/README.md) covers a complete local deployment and a remote demo through an HTTPS proxy. The demo can reuse the development database and uploaded photos; changes through that deployment then affect the same records. The configuration also supports an isolated rehearsal database. Use test-mode Stripe keys for demos and set `WEB_ORIGIN` to the public HTTPS address before starting Commerce.

### Share a local demo with Cloudflare Tunnel

This temporary setup publishes the Docker deployment from your computer. Install `cloudflared` and make it available on your PATH. The commands below use PowerShell and the development database; the remote site will read and modify those same records. Back up PostgreSQL and `.data/uploads/` before sharing the link.

1. Keep the development database running with `npm.cmd run infra:up`. Prepare `.env.deploy` and the local TLS certificate using the [Docker Compose guide](deploy/README.md). In `.env.deploy`, set `DATABASE_URL` to the credentials and database name from your development `.env`, replacing its host and port with `ok-family-postgres-1:5432`. Set `WEB_ORIGIN=https://localhost:8443`, `DEPLOY_BIND_IP=127.0.0.1`, and `DEPLOY_HTTPS_PORT=8443`. If your HTTPS port is occupied, choose another local port and use it consistently below.
2. From the repository root, build the current code and start the shared-database deployment:

   ```powershell
   $compose = @('--env-file', '.env.deploy', '-f', 'compose.deploy.yml', '-f', 'compose.deploy.shared.yml')
   docker compose @compose build frontend migrate
   docker compose @compose up -d --no-build --wait
   ```

3. In a second terminal, start the tunnel and leave it running. Replace `8443` if you configured another HTTPS port:

   ```powershell
   $tlsCert = (Resolve-Path .data/deploy-tls/fullchain.pem).Path
   cloudflared tunnel --url https://localhost:8443 --origin-ca-pool $tlsCert
   ```

   The terminal prints a temporary `https://...trycloudflare.com` URL. Change `WEB_ORIGIN` in `.env.deploy` to that exact URL, without a trailing slash, then run `docker compose @compose up -d --no-build --wait` again in the first terminal. This updates the services' allowed origin and Stripe's return URL. Open `<public-url>/admin/ingresar` and sign in again; cookies from `localhost` do not carry over to the public domain.

4. To demonstrate payments, use only Stripe sandbox credentials. Set `STRIPE_MODE=test`, `STRIPE_CHECKOUT_ENABLED=true`, and `STRIPE_SECRET_KEY` in `.env.deploy`. In a third terminal, start the Stripe listener and keep it running:

   ```powershell
   stripe.cmd listen --events checkout.session.completed,checkout.session.expired,payment_intent.payment_failed --forward-to https://localhost:8443/api/payments/stripe/webhook --skip-verify
   ```

   Copy the listener's `whsec_...` value to `STRIPE_WEBHOOK_SECRET` in `.env.deploy`, then run `docker compose @compose up -d --no-build --wait` again. The listener forwards signed sandbox events to the local webhook; check for a `200` response after a test payment.

Quick Tunnel URLs change when the tunnel restarts. Each time, update `WEB_ORIGIN` and recreate the Compose services as above. Stop the tunnel and Stripe listener with `Ctrl+C`; stop the deployment with `docker compose @compose down` from the project root. Keep the development database running separately if you still need it locally.

## Project layout

```text
apps/
  frontend/          Next.js storefront and dashboard
  api-gateway/       HTTP entry point
  auth-service/      Accounts and sessions
  catalog-service/   Product catalog and uploads
  commerce-service/  Cart, orders, and payments
packages/
  shared/            Shared contracts
  database/          Prisma schema, migrations, and seed
  service-kit/       HTTP configuration and validation
scripts/             Development and owner setup
tests/               Integration tests
deploy/              Docker proxy configuration and guide
```

Secrets belong in local environment files and must not be committed. The services currently share one PostgreSQL schema; they are separate processes, not independently isolated databases.
