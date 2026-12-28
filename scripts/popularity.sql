-- Apply on an isolated database branch first. No historic counts are invented.
CREATE TABLE IF NOT EXISTS movie_view_daily (
 movie_id integer NOT NULL REFERENCES movies(id),
 day date NOT NULL,
 starts bigint NOT NULL DEFAULT 0 CHECK (starts >= 0),
 PRIMARY KEY (day,movie_id)
);
