import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { parseRequest } from '@/server/http';
import { marketplaceRoute } from '@/server/marketplace/route';
import { caseActionSchema } from '@/server/marketplace/schemas';
import { listReviews, startReview, simulatePayment } from '@/server/marketplace/reviews';

export const runtime = 'nodejs';
const payment = caseActionSchema.extend({ paymentId: z.uuid(), outcome: z.enum(['paid','cancelled','failed']) });

export function GET(request: NextRequest) {
  return marketplaceRoute(request, actor => listReviews(actor.id));
}
export function POST(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { id, revision } = await parseRequest(request, caseActionSchema);
    return { review: await startReview(actor.id, id, revision) };
  });
}
export function PATCH(request: NextRequest) {
  return marketplaceRoute(request, async actor => {
    const { id, revision, paymentId, outcome } = await parseRequest(request, payment);
    return simulatePayment(actor.id, id, revision, paymentId, outcome);
  });
}
