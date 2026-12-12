CREATE TABLE marketplace_reviews (
  id uuid PRIMARY KEY,
  case_id uuid NOT NULL REFERENCES marketplace_cases(id) ON DELETE CASCADE,
  review_revision integer NOT NULL CHECK (review_revision > 0),
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL CHECK (currency = 'RUB'),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  completed_at timestamptz
);
CREATE UNIQUE INDEX one_active_review_per_case ON marketplace_reviews(case_id) WHERE completed_at IS NULL;

CREATE TABLE marketplace_review_payments (
  external_id uuid PRIMARY KEY,
  review_id uuid NOT NULL REFERENCES marketplace_reviews(id) ON DELETE CASCADE,
  provider text NOT NULL,
  amount_minor integer NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX one_live_review_payment ON marketplace_review_payments(review_id)
  WHERE status IN ('paid', 'pending');
CREATE INDEX latest_review_payment ON marketplace_review_payments(review_id, created_at DESC);

-- Одобренная работа завершает заявку. Исправления после отклонения остаются в ней.
CREATE FUNCTION close_approved_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE marketplace_reviews SET completed_at = now()
    WHERE case_id = NEW.id AND completed_at IS NULL AND paid_at IS NOT NULL;
  RETURN NEW;
END;
$$;
CREATE TRIGGER approved_review AFTER UPDATE OF status ON marketplace_cases
  FOR EACH ROW WHEN (NEW.status = 'approved') EXECUTE FUNCTION close_approved_review();
