import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import cors from "cors";
import express, { type Request as ExpressRequest, type Response as ExpressResponse } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

loadEnv({ path: resolve(process.cwd(), "backend/.env") });

type RouteHandler = (request: Request, params: Record<string, string>) => Promise<Response | undefined>;
type ApiRoute = {
  method: "GET" | "POST";
  path: string;
  handler: RouteHandler;
  limiter?: ReturnType<typeof rateLimit>;
};

async function startServer() {
const [
  health,
  dashboard,
  schedules,
  registerProfile,
  locations,
  resolveRidePlace,
  resolveLocation,
  rides,
  rideStatus,
  rideViaStop,
  roleApplications,
  societies,
  profiles,
  batteries,
  adminRoutes,
  vehicles,
  zones,
  sos,
  resolveSos,
  telemetry,
  presence,
  zoneMatch,
] = await Promise.all([
  import("../src/app/api/health/route"),
  import("../src/app/api/dashboard/route"),
  import("../src/app/api/schedules/route"),
  import("../src/app/api/auth/register-profile/route"),
  import("../src/app/api/locations/route"),
  import("../src/app/api/locations/resolve-place/route"),
  import("../src/app/api/locations/resolve/route"),
  import("../src/app/api/rides/route"),
  import("../src/app/api/rides/[rideId]/status/route"),
  import("../src/app/api/rides/[rideId]/via-stop/route"),
  import("../src/app/api/admin/role-applications/route"),
  import("../src/app/api/admin/societies/route"),
  import("../src/app/api/admin/profiles/route"),
  import("../src/app/api/admin/batteries/route"),
  import("../src/app/api/admin/routes/route"),
  import("../src/app/api/admin/vehicles/route"),
  import("../src/app/api/admin/zones/route"),
  import("../src/app/api/sos/route"),
  import("../src/app/api/sos/[alertId]/resolve/route"),
  import("../src/app/api/telemetry/bms/route"),
  import("../src/app/api/vehicles/presence/route"),
  import("../src/app/api/zones/match/route"),
]);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Try again later." },
});

const gpsLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many GPS updates. Try again shortly." },
});

const apiRoutes: ApiRoute[] = [
  { method: "GET", path: "/api/health", handler: () => health.GET() },
  { method: "GET", path: "/api/dashboard", handler: (request) => dashboard.GET(request) },
  { method: "GET", path: "/api/schedules", handler: (request) => schedules.GET(request) },
  { method: "POST", path: "/api/schedules", handler: (request) => schedules.POST(request) },
  { method: "POST", path: "/api/auth/register-profile", handler: (request) => registerProfile.POST(request), limiter: authLimiter },
  { method: "GET", path: "/api/locations", handler: () => locations.GET() },
  { method: "POST", path: "/api/locations/resolve-place", handler: (request) => resolveRidePlace.POST(request), limiter: gpsLimiter },
  { method: "POST", path: "/api/locations/resolve", handler: (request) => resolveLocation.POST(request), limiter: gpsLimiter },
  { method: "POST", path: "/api/rides", handler: (request) => rides.POST(request) },
  {
    method: "POST",
    path: "/api/rides/:rideId/status",
    handler: (request, params) => rideStatus.POST(request, { params: Promise.resolve({ rideId: params.rideId }) }),
  },
  {
    method: "POST",
    path: "/api/rides/:rideId/via-stop",
    handler: (request, params) => rideViaStop.POST(request, { params: Promise.resolve({ rideId: params.rideId }) }),
  },
  { method: "GET", path: "/api/admin/role-applications", handler: (request) => roleApplications.GET(request) },
  { method: "POST", path: "/api/admin/role-applications", handler: (request) => roleApplications.POST(request) },
  { method: "POST", path: "/api/admin/societies", handler: (request) => societies.POST(request) },
  { method: "POST", path: "/api/admin/profiles", handler: (request) => profiles.POST(request) },
  { method: "POST", path: "/api/admin/batteries", handler: (request) => batteries.POST(request) },
  { method: "POST", path: "/api/admin/routes", handler: (request) => adminRoutes.POST(request) },
  { method: "POST", path: "/api/admin/vehicles", handler: (request) => vehicles.POST(request) },
  { method: "GET", path: "/api/admin/zones", handler: (request) => zones.GET(request) },
  { method: "POST", path: "/api/admin/zones", handler: (request) => zones.POST(request) },
  { method: "POST", path: "/api/sos", handler: (request) => sos.POST(request) },
  {
    method: "POST",
    path: "/api/sos/:alertId/resolve",
    handler: (request, params) => resolveSos.POST(request, { params: Promise.resolve({ alertId: params.alertId }) }),
  },
  { method: "POST", path: "/api/telemetry/bms", handler: (request) => telemetry.POST(request) },
  { method: "GET", path: "/api/vehicles/presence", handler: (request) => presence.GET(request) },
  { method: "POST", path: "/api/vehicles/presence", handler: (request) => presence.POST(request) },
  { method: "POST", path: "/api/zones/match", handler: (request) => zoneMatch.POST(request), limiter: gpsLimiter },
];

function toWebRequest(request: ExpressRequest): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(name, value);
    else if (Array.isArray(value)) headers.set(name, value.join(", "));
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const body = hasBody && request.body !== undefined ? JSON.stringify(request.body) : undefined;
  if (body && !headers.has("content-type")) headers.set("content-type", "application/json");

  return new Request(`http://${request.headers.host ?? "localhost"}${request.originalUrl}`, {
    method: request.method,
    headers,
    body,
  });
}

async function sendWebResponse(webResponse: Response, response: ExpressResponse) {
  webResponse.headers.forEach((value, name) => {
    if (name.toLowerCase() !== "content-length" && name.toLowerCase() !== "transfer-encoding") {
      response.setHeader(name, value);
    }
  });
  response.status(webResponse.status);
  if (webResponse.status === 204 || webResponse.status === 304) {
    response.end();
    return;
  }
  response.send(Buffer.from(await webResponse.arrayBuffer()));
}

function stringParams(params: ExpressRequest["params"]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === "string") result[name] = value;
  }
  return result;
}

const app = express();
const allowedOrigins = (process.env.FRONTEND_ORIGINS ?? "http://localhost:3000,http://localhost:3001")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("This frontend origin is not allowed by the API."));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type"],
  maxAge: 600,
}));
app.use(express.json({ limit: "64kb" }));

for (const apiRoute of apiRoutes) {
  const method = apiRoute.method.toLowerCase() as "get" | "post";
  app[method](apiRoute.path, ...(apiRoute.limiter ? [apiRoute.limiter] : []), async (request, response, next) => {
    try {
      const webResponse = await apiRoute.handler(toWebRequest(request), stringParams(request.params));
      if (!webResponse) throw new Error(`The ${apiRoute.method} ${apiRoute.path} handler returned no response.`);
      await sendWebResponse(webResponse, response);
    } catch (error) {
      next(error);
    }
  });
}

app.use((request, response) => {
  response.status(404).json({ error: "API endpoint not found." });
});

app.use((error: unknown, _request: ExpressRequest, response: ExpressResponse, _next: express.NextFunction) => {
  void _next;
  if (error instanceof SyntaxError && "body" in error) {
    response.status(400).json({ error: "Request body must be valid JSON." });
    return;
  }
  console.error("API request failed.", error);
  response.status(500).json({ error: "The API could not complete this request." });
});

const port = Number(process.env.API_PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("API_PORT must be an integer between 1 and 65535.");
}

app.listen(port, () => {
  console.log(`EVkap API listening on http://localhost:${port}`);
});
}

void startServer().catch((error: unknown) => {
  console.error("EVkap API server failed to start.", error);
  process.exitCode = 1;
});
