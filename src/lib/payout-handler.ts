import type { ExpectedPayoutReport } from './payout-store';
import type { PayoutPlan } from '../components/war/types';
import { applyPayoutMutation, PayoutError, type PayoutActor } from './payout-service';

import { apiError, canManagePayouts, jsonResponse } from './permissions';
import { readJsonBody, RequestBodyError } from './request-body';
import { parseReportName, record, PAYOUT_MUTATION_MAX_BYTES, ValidationError } from './api-validation';
type UpdatePayout = (name: string, factionId: number, mutate: (report: unknown) => PayoutPlan, expectedReport?: ExpectedPayoutReport) => Promise<PayoutPlan>;


export function createPayoutHandler(
  authenticate: (request: Request) => Promise<PayoutActor | null>,
  update: UpdatePayout,
  now = () => new Date().toISOString(),
) {
  return async (request: Request): Promise<Response> => {
    try {
      const actor = await authenticate(request);
      if (!actor) throw new PayoutError(401, 'Sign in to manage payouts.');
      if (!canManagePayouts(actor)) throw new PayoutError(403, 'Only Rosharan faction leadership may manage payouts.');
      const body = record(await readJsonBody(request, { maxBytes: PAYOUT_MUTATION_MAX_BYTES, timeoutMs: 5000 }));
      body.name = parseReportName(body.name);
      let expectedReport: ExpectedPayoutReport | undefined;
      if (body.action === 'accept') {
        if (typeof body.reportId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.reportId)) {
          throw new PayoutError(400, 'A saved report UUID is required. Reload the saved report before accepting payouts.');
        }
        if (!Number.isSafeInteger(body.expectedReportRevision) || (body.expectedReportRevision as number) < 1) {
          throw new PayoutError(400, 'expectedReportRevision must be a positive safe integer. Reload the saved report.');
        }
        expectedReport = { reportId: body.reportId.toLowerCase(), expectedReportRevision: body.expectedReportRevision as number };
      }
      const payout = await update(body.name as string, actor.factionId, report => applyPayoutMutation(report, body, actor, now()), expectedReport);
      return jsonResponse({ ok: true, payout });
    } catch (error) {
      if (error instanceof PayoutError || error instanceof RequestBodyError || error instanceof ValidationError) return apiError(error.message, error.status);
      return apiError('Payout could not be saved. Retry or reload the report.', 500);
    }
  };
}
