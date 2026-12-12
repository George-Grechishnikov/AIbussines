CREATE TABLE rosa_users (
  id uuid PRIMARY KEY,
  github_id text NOT NULL UNIQUE,
  github_login text NOT NULL
);

CREATE TABLE rosa_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES rosa_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX rosa_sessions_expiry ON rosa_sessions(expires_at);

CREATE TABLE marketplace_profiles (
  user_id uuid PRIMARY KEY REFERENCES rosa_users(id),
  details jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'published', 'paused', 'rejected')),
  revision integer NOT NULL DEFAULT 1,
  reviewed_by uuid REFERENCES rosa_users(id),
  review_note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE marketplace_cases (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES marketplace_profiles(user_id),
  details jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
  revision integer NOT NULL DEFAULT 1,
  experience_verified boolean NOT NULL DEFAULT false,
  kpi_verified boolean NOT NULL DEFAULT false,
  reviewed_by uuid REFERENCES rosa_users(id),
  review_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'approved' OR (NOT experience_verified AND NOT kpi_verified)),
  CHECK (NOT kpi_verified OR experience_verified)
);
CREATE INDEX marketplace_cases_by_profile ON marketplace_cases(user_id, status);

CREATE TABLE marketplace_passports (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES rosa_users(id),
  analysis_input jsonb NOT NULL,
  project_profile jsonb NOT NULL,
  strategy text NOT NULL CHECK (strategy IN ('ai', 'automation')),
  net_monthly double precision NOT NULL,
  rules_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
