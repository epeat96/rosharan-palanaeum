import type { APIRoute } from "astro";
import { getUserAuth } from "../../../lib/auth";
import { createRawEventsHandler } from "../../../lib/raw-events-handler";

export const GET: APIRoute = createRawEventsHandler({
  getAuth: getUserAuth,
  loadDatabase: async () => (await import("../../../lib/db")).db,
});
