# EVkap database ER diagram

The four user classes share one `profiles` table. Its `role` column is constrained to `PASSENGER`, `DRIVER`, `COMMUNITY_ADMIN`, or `SUPER_ADMIN`; this keeps shared identity fields normalized while allowing role-specific dashboards and permissions. Role assignment is performed by a trusted administrator, not by the login page.

```mermaid
erDiagram
  AUTH_USERS {
    uuid id PK
  }
  SOCIETIES {
    uuid id PK
    string name
    string tenant_type
    boolean is_active
  }
  PROFILES {
    uuid id PK
    uuid society_id FK
    string role "PASSENGER | DRIVER | COMMUNITY_ADMIN | SUPER_ADMIN"
    string full_name
    string email
    boolean is_active
  }
  ZONES {
    uuid id PK
    uuid society_id FK
    string name_en
    string zone_type
    float center_lat
    float center_lng
  }
  ROUTES {
    uuid id PK
    uuid society_id FK
    uuid origin_zone_id FK
    uuid destination_zone_id FK
    numeric fixed_fare_bdt
    boolean is_active
  }
  VEHICLES {
    uuid id PK
    uuid society_id FK
    uuid assigned_driver_id FK
    uuid current_zone_id FK
    string registration_no
    string operational_status
  }
  BATTERIES {
    uuid id PK
    uuid society_id FK
    uuid bound_vehicle_id FK
    string battery_serial_no
    numeric last_soc_percent
  }
  RIDES {
    uuid id PK
    uuid society_id FK
    uuid passenger_id FK
    uuid driver_id FK
    uuid vehicle_id FK
    uuid route_id FK
    uuid pickup_zone_id FK
    uuid dropoff_zone_id FK
    string status
    numeric fixed_fare_bdt
  }
  RECURRING_SCHEDULES {
    uuid id PK
    uuid society_id FK
    uuid passenger_id FK
    uuid pickup_zone_id FK
    uuid dropoff_zone_id FK
    time departure_time
  }
  SUBSCRIPTIONS {
    uuid id PK
    uuid society_id FK
    uuid passenger_id FK
    date billing_month
    string payment_status
  }
  GARAGE_SHIFT_LOGS {
    uuid id PK
    uuid society_id FK
    uuid vehicle_id FK
    uuid driver_id FK
    timestamptz shift_started_at
  }
  SOS_ALERTS {
    uuid id PK
    uuid society_id FK
    uuid ride_id FK
    uuid triggered_by FK
    uuid zone_id FK
    uuid resolved_by FK
    string status
  }
  AUDIT_LOGS {
    uuid id PK
    uuid society_id FK
    uuid actor_id FK
    string action
    string entity_type
  }

  AUTH_USERS ||--o| PROFILES : "may have profile"
  SOCIETIES ||--o{ PROFILES : "has members"
  SOCIETIES ||--o{ ZONES : "defines"
  SOCIETIES ||--o{ ROUTES : "approves"
  SOCIETIES ||--o{ VEHICLES : "registers"
  SOCIETIES ||--o{ BATTERIES : "tracks"
  SOCIETIES ||--o{ RIDES : "contains"
  SOCIETIES ||--o{ RECURRING_SCHEDULES : "contains"
  SOCIETIES ||--o{ SUBSCRIPTIONS : "contains"
  SOCIETIES ||--o{ GARAGE_SHIFT_LOGS : "records"
  SOCIETIES ||--o{ SOS_ALERTS : "receives"
  SOCIETIES o|--o{ AUDIT_LOGS : "scopes"

  PROFILES ||--o{ VEHICLES : "assigned driver"
  ZONES o|--o{ VEHICLES : "current location"
  VEHICLES o|--o{ BATTERIES : "has"
  ZONES ||--o{ ROUTES : "origin"
  ZONES ||--o{ ROUTES : "destination"

  PROFILES ||--o{ RIDES : "passenger"
  PROFILES o|--o{ RIDES : "driver"
  VEHICLES o|--o{ RIDES : "assigned vehicle"
  ROUTES ||--o{ RIDES : "booked route"
  ZONES ||--o{ RIDES : "pickup"
  ZONES ||--o{ RIDES : "dropoff"

  PROFILES ||--o{ RECURRING_SCHEDULES : "owns"
  ZONES ||--o{ RECURRING_SCHEDULES : "pickup"
  ZONES ||--o{ RECURRING_SCHEDULES : "dropoff"
  PROFILES ||--o{ SUBSCRIPTIONS : "owns"
  VEHICLES ||--o{ GARAGE_SHIFT_LOGS : "shift vehicle"
  PROFILES ||--o{ GARAGE_SHIFT_LOGS : "shift driver"

  RIDES o|--o{ SOS_ALERTS : "related ride"
  PROFILES ||--o{ SOS_ALERTS : "triggered by"
  PROFILES o|--o{ SOS_ALERTS : "resolved by"
  ZONES ||--o{ SOS_ALERTS : "reported at"
  PROFILES o|--o{ AUDIT_LOGS : "audit actor"
```

`AUTH_USERS` is managed by Supabase Auth. Tenant-owned references use composite foreign keys that include `society_id`; `routes.via_zone_ids` and `rides.via_zone_check_ins` are UUID arrays rather than relational foreign keys.

## Role-specific workspaces

| User class | Stored role | Login path | Dashboard |
| --- | --- | --- | --- |
| Passenger | `PASSENGER` | `/login/passenger` | Ride booking, trip history, schedules and safety |
| Driver | `DRIVER` | `/login/driver` | Shift status, dispatch and trip controls |
| Community Admin | `COMMUNITY_ADMIN` | `/login/community-admin` | Community fleet, route governance and safety |
| Super Admin | `SUPER_ADMIN` | `/login/super-admin` | Network and tenant administration |

Each login path checks the signed-in user's active profile role before entering the dashboard. Selecting a different login path does not change or grant a role.
