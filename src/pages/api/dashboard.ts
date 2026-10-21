import type { APIRoute } from 'astro';
import { getUserAuth, getRequestTornKey } from '../../lib/auth';
import { createDashboardHandler, createDashboardService } from '../../lib/dashboard-service';
import { loadDashboardLibrary } from '../../lib/dashboard-library';
import { loadDashboardRoster } from '../../lib/dashboard-upstream';
import { reserveInbound, reserveProxySession } from '../../lib/upstream-policy';
import { upstreamFailure } from '../../lib/upstream-http';

const roster = createDashboardService({ loadRoster: loadDashboardRoster });
const handle = createDashboardHandler({
  authenticate: async request => {
    const auth = await getUserAuth(request);
    if (auth) reserveProxySession(auth.id);
    return auth;
  },
  credential: getRequestTornKey,
  roster: roster.read,
  library: auth => loadDashboardLibrary(auth.factionId),
});
export const GET: APIRoute = async context => {
  try {
    reserveInbound('proxy', context.request, () => context.clientAddress);
    return await handle(context.request);
  } catch (error) { return upstreamFailure(error); }
};
