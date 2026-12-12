ALTER TABLE rosa_users
  ALTER COLUMN github_id DROP NOT NULL,
  ALTER COLUMN github_login DROP NOT NULL,
  ADD CONSTRAINT github_identity_pair CHECK ((github_id IS NULL) = (github_login IS NULL));

CREATE TABLE rosa_credentials (
  user_id uuid PRIMARY KEY REFERENCES rosa_users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL CHECK (email = lower(trim(email))),
  salt bytea NOT NULL,
  password_hash bytea NOT NULL
);
