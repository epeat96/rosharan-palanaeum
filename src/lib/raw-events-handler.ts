import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { apiError, canManageReports, jsonResponse, serverError, type UserAuth } from "./permissions";
import {
  RawEventsQueryError,
  parseRawEventsQuery,
  buildRawEventsQuery,
  rawEventsPage,
} from "./raw-report-events";
export function createRawEventsHandler(dependencies: {
  getAuth: (request: Request) => Promise<UserAuth | null>;
  loadDatabase: () => Promise<NodePgDatabase<any>>;
}) {
  return async ({ request }: { request: Request }): Promise<Response> => {
    try {
      const auth = await dependencies.getAuth(request);
      if (!auth) return apiError("Unauthorized", 401);
      if (!canManageReports(auth)) return apiError("Commander rank or above required", 403);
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
