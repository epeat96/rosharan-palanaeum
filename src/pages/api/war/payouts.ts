import type { APIRoute } from 'astro';
import { getPool } from '../../../lib/db';
import { requireFreshUserAuth } from '../../../lib/auth';
import { createPayoutHandler } from '../../../lib/payout-handler';
import { updatePayoutLocked } from '../../../lib/payout-store';

const handlePayout = createPayoutHandler(requireFreshUserAuth, (name, factionId, mutate, expectedReport) =>
  updatePayoutLocked(getPool(), name, factionId, mutate, expectedReport),
);

export const POST: APIRoute = ({ request }) => handlePayout(request);
