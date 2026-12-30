-- Owner 0 is the administrator. Negative media IDs are movies, positive IDs are YouTube entries.
CREATE TABLE IF NOT EXISTS kp_watch_history (
 account_id integer NOT NULL CHECK(account_id>=0),
 media_id integer NOT NULL CHECK(media_id<>0),
 episode integer NOT NULL CHECK(episode BETWEEN 0 AND 100000),
 episode_name varchar(120) NOT NULL,
 seconds integer NOT NULL DEFAULT 0 CHECK(seconds BETWEEN 0 AND 86400),
 duration integer NOT NULL DEFAULT 0 CHECK(duration BETWEEN 0 AND 86400),
 watched_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account_id,media_id)
);
CREATE INDEX IF NOT EXISTS kp_watch_history_expiry ON kp_watch_history(watched_at);
