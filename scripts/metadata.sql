create table if not exists kphim_metadata (
 slot integer primary key check(slot between 0 and 8191),
 movie_id integer not null, identity_key text not null,
 payload jsonb not null check(octet_length(payload::text)<=4096),
 refresh_after timestamptz not null
);
create table if not exists kphim_meta_budget (
 provider text primary key check(provider in ('tmdb','omdb')),
 day date not null, used integer not null
);
