CREATE TABLE IF NOT EXISTS movies (
 id integer GENERATED ALWAYS AS IDENTITY (START WITH 1000000) PRIMARY KEY,
 identity_key text UNIQUE NOT NULL,
 modified timestamptz NOT NULL,
 data jsonb NOT NULL,
 search_text text NOT NULL,
 playable boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS movies_recent ON movies (playable DESC,modified DESC,id);
CREATE INDEX IF NOT EXISTS movies_kind ON movies ((data->>'kind'),playable DESC,modified DESC,id);
CREATE TABLE IF NOT EXISTS movie_sources (
 provider text NOT NULL,
 slug text NOT NULL,
 movie_id integer NOT NULL REFERENCES movies(id),
 PRIMARY KEY (provider,slug)
);
CREATE INDEX IF NOT EXISTS movie_source_idx ON movie_sources(movie_id);
CREATE TABLE IF NOT EXISTS sync_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 created_at timestamptz DEFAULT now(),
 report jsonb NOT NULL
);
CREATE OR REPLACE VIEW genres AS
 SELECT DISTINCT trim(genre) AS name FROM movies, lateral unnest(string_to_array(data->>'genre',' · ')) genre WHERE genre<>'';
CREATE OR REPLACE VIEW countries AS
 SELECT DISTINCT trim(country) AS name FROM movies, lateral unnest(string_to_array(data->>'country',', ')) country WHERE country<>'';
