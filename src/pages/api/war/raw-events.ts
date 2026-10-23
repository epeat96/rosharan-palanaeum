import type { APIRoute } from "astro";
import { requireFreshUserAuth } from "../../../lib/auth";
import { createRawEventsHandler } from "../../../lib/raw-events-handler";

export const GET: APIRoute = createRawEventsHandler({
  getAuth: requireFreshUserAuth,
  loadDatabase: async () => (await import("../../../lib/db")).db,
});
