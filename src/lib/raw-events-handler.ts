import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { apiError, jsonResponse, serverError } from "./permissions";
import {
  RawEventsQueryError,
  parseRawEventsQuery,
  buildRawEventsQuery,
  rawEventsPage,
} from "./raw-report-events";
export function createRawEventsHandler(dependencies: {
  getAuth: (request: Request) => Promise<{ factionId: number } | null>;
  loadDatabase: () => Promise<NodePgDatabase<any>>;
}) {
  return async ({ request }: { request: Request }): Promise<Response> => {
    try {
      const auth = await dependencies.getAuth(request);
      if (!auth) return apiError("Unauthorized", 401);
      const query = parseRawEventsQuery(new URL(request.url), auth.factionId);
      const database = await dependencies.loadDatabase();
      return jsonResponse(
        rawEventsPage(query, await buildRawEventsQuery(database, query)),
      );
    } catch (error) {
      return error instanceof RawEventsQueryError
        ? apiError(error.message, 400)
        : serverError("Load raw event page");
    }
  };
}
