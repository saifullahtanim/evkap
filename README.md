# EVkap

EVkap is a zone-based electric vehicle ride-booking PWA for residential communities and university campuses in Bangladesh. This repository contains the runnable dashboard and Supabase backend foundation.

## What is included

- Four role workspaces: Passenger, Driver, Community Admin and Super Admin, selected from the signed-in user's database profile.
- Passenger ride booking with OpenStreetMap map-pin selection for pickup and destination points inside the selected service areas.
- Driver dispatch with online/offline controls, ride acceptance, trip progress, via-stop check-in and cash receipts.
- Community administration for service areas, fleet/driver assignment, approved routes/fares, staff onboarding and SOS response.
- Multi-tenant Supabase PostgreSQL migration with 12 tables, row-level security and audit triggers.
- Four role-specific login pages (`/login/passenger`, `/login/driver`, `/login/community-admin`, `/login/super-admin`) that verify the account's assigned database role.
- Database entities and four role classes documented in [supabase/ERD.md](./supabase/ERD.md).
- Authenticated APIs for rides, ride transitions, zone matching, vehicle presence and SOS.
- Health endpoint (`/api/health`) for demo/cloud configuration status.
- Installable PWA manifest and offline app-shell service worker.

The dashboard focuses on booking/map, driver dispatch, service areas, fleet, routes/fares, staff onboarding and SOS. Optional schedule, garage/battery-management, society-provisioning and audit screens are not part of the current dashboard. Existing database migrations, records and backend endpoints are retained for compatibility; no data is deleted. The dashboard requires a signed-in Supabase account with an active profile. Its role is assigned by an administrator and cannot be selected or changed on the login form. Ride records, approved fares, vehicle presence and SOS alerts are loaded from Supabase. A booking uses a simulated payment only; no money is transferred. Drivers can share phone GPS while online, with the app open and location permission granted. Passengers can select pickup and drop-off pins directly on the OpenStreetMap map; place labels are resolved from OpenStreetMap data and points are restricted to within 2.5 km of their selected service-area center. Exact coordinates are stored with the ride and used for nearest-driver matching. Service-area centers are approximate and do not represent surveyed boundaries or live operator coverage. The fare shown before booking is only an estimate; the approved route sets the final fare.

## Run locally

Requirements: Node.js 20.9 or newer and npm.

```powershell
# Open PowerShell in the repository root.
npm install
npm run dev
```

In a second terminal, start the standalone API with `npm run dev:api`. Open [http://localhost:3000](http://localhost:3000). Unsigned visitors are sent to the role selection page at `/login`.

```js
localStorage.removeItem("evkap-demo-v3:<your-supabase-user-id>")
localStorage.removeItem("evkap-service-location:<your-supabase-user-id>")
```

## Supabase setup

1. Create a Supabase project. In PowerShell from the `evkap-app` folder, run `Copy-Item .env.example .env.local` and `Copy-Item backend\.env.example backend\.env`.
2. In **Project Settings → API Keys**, copy the Project URL and that same project's anon or publishable key into both environment files. A publishable key starts with `sb_publishable_`; do not put a Google Maps key or a Supabase secret/service-role key in this setting. Put `SUPABASE_SERVICE_ROLE_KEY` only in `backend\.env`; never expose it with a `NEXT_PUBLIC_` prefix or commit it. The browser maps key belongs in `.env.local` as `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; the server Geocoding key belongs in `backend\.env` as `GOOGLE_MAPS_API_KEY`. Restrict both Google keys to their required APIs and referrers.
3. Keep `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` in `.env.local`, save both files, then run `npm run dev` and `npm run dev:api` in separate terminals. Restart both services after changing environment values.
4. For an already linked project, preview and apply pending migrations and the configured seed with `npx --yes supabase@latest db push --remote --include-seed --dry-run`, then `npx --yes supabase@latest db push --remote --include-seed`. The migration set includes service locations/role applications, simulated payments, server-role privileges, route validation and `20261215180000_ride_place_endpoints.sql` for validated, exact ride pickup/drop-off places and dispatch. For a new empty project, create the initial schema and seed the service-area row before applying later migrations. Do not delete or rewrite migrations already recorded in the remote migration history, and do not run `db reset` against a database whose data you want to keep. The empty `20261214192800_auth_profiles.sql` is already part of this project's history; leave it in place.
5. Registration is available at `/register`. Email confirmation is disabled so new users can sign in immediately without an OTP. Keep `auth.email.enable_confirmations` set to `false` in the linked Supabase project. Passenger accounts activate immediately; driver/admin role requests remain pending until an administrator approves them. Disabling email confirmation means the app does not verify that a new user owns the address they enter.
6. Demo zone centers and fares are placeholders. Verify them against actual operating areas and approved route prices before enabling real service.

Passwords are handled by Supabase Auth rather than stored in `public.profiles`. New or changed passwords must be at least 6 characters; letters, numbers, and symbols are all accepted without a strength meter or password generator. Profile name and phone details can be edited in Profile settings; email changes require confirmation.

The authenticated API routes accept a Supabase access token as `Authorization: Bearer <access-token>`. Tenant and role assignment must be completed through a trusted onboarding process, not user-editable signup metadata.

`POST /api/rides` accepts `{ "pickupZoneId": "...", "dropoffZoneId": "...", "paymentMethod": "BKASH", "pickupPlace": { "latitude": 23.82, "longitude": 90.43, "label": "Block C" }, "dropoffPlace": null }`; place fields are optional. The API and database verify that each supplied point is within 2.5 km of its selected service area. The fare comes from the approved area route, and the ride plus demo-payment record are created in one database transaction; a fare supplied by the browser is never trusted. Supported demo methods are `BKASH`, `NAGAD`, `ROCKET` and `CARD`; the UI clearly states that no money is transferred. `POST /api/rides/{rideId}/status` runs the guarded accept/start/complete database transitions.

`POST /api/sos` accepts `{ "zoneId": "...", "rideId": "...", "latitude": 23.7, "longitude": 90.4 }`. The tenant ID is derived from the zone in the database.

`POST /api/zones/match` accepts GPS coordinates or a `manualZoneId` for a driver override. It maps GPS to the nearest configured zone using Haversine distance. Drivers may go online or offline; while online, the browser sends phone GPS updates to the API while the app remains open and location permission is granted. Browsers cannot guarantee background tracking after the app is closed; unattended tracking needs a native app or dedicated tracker integration. `POST /api/telemetry/bms` saves a registered battery's state-of-charge and charging state for a community administrator.

`POST /api/admin/societies` provisions a tenant for an authenticated super administrator and returns a one-time invitation code. `POST /api/admin/profiles` assigns an existing verified account a driver or community-admin role; community admins may onboard drivers only. `POST /api/admin/vehicles` registers vehicles after verifying tenant-bound driver and zone assignments.

`POST /api/vehicles/presence` updates a driver's assigned vehicle availability. `POST /api/sos/{alertId}/resolve` runs the tenant-checked SOS resolution transition.

`GET /api/health` reports whether cloud configuration is present.

## Quality checks

```powershell
npm run lint
npx tsc --noEmit
npm run build
```

## Notes

- The embedded Google Maps key is visible in the browser by design; restrict it by HTTP referrer and API, monitor its quota, and never expose the server-side Geocoding key.
- Demo area coordinates are approximate and must be replaced with surveyed WGS-84 locations before operational use.
- Production multi-tenant onboarding, Supabase Realtime subscriptions, hardware BMS feeds and deployment require project-specific provider credentials/configuration.
- Demo interactions use browser storage; production records should be written through authenticated Supabase-backed APIs.
