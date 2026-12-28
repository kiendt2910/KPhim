CREATE TABLE IF NOT EXISTS catalog_meta (
 movie_id integer PRIMARY KEY REFERENCES movies(id),
 identity_key text NOT NULL,
 genres text[] NOT NULL,
 family text,
 label text,
 part integer,
 aliases text NOT NULL,
 CHECK ((family IS NULL AND part IS NULL) OR (family IS NOT NULL AND part > 0))
);
CREATE INDEX IF NOT EXISTS catalog_family ON catalog_meta(family,part) WHERE family IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalog_genres ON catalog_meta USING gin(genres);
CREATE INDEX IF NOT EXISTS movies_year ON movies ((data->>'year'));
CREATE INDEX IF NOT EXISTS movies_country ON movies USING gin(string_to_array(data->>'country',', '));
