export type Review = {
  id: string;
  caseId: string;
  reviewRevision: number;
  amountMinor: number;
  currency: 'RUB';
  paymentId: string;
  paymentStatus: 'pending' | 'paid' | 'cancelled' | 'failed';
};
export type ReviewList = {
  reviews: Review[];
  testMode: boolean;
  amountMinor: number;
  currency: 'RUB';
};
