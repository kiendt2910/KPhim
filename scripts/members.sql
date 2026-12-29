create table if not exists kp_members (
 id integer generated always as identity primary key,
 username text not null unique check(username ~ '^[a-z0-9_]{3,32}$'),
 password_hash text not null,
 created_at timestamptz not null default now(),
 last_login timestamptz,
 blocked boolean not null default false
);
create table if not exists kp_invites (
 id integer generated always as identity primary key,
 digest text not null unique,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked boolean not null default false,
 used_by integer references kp_members(id)
);
create table if not exists kp_sessions (
 digest text primary key,
 member_id integer not null references kp_members(id),
 expires_at timestamptz not null
);
create index if not exists kp_sessions_member on kp_sessions(member_id);
create table if not exists kp_limits (
 bucket text primary key, attempts integer not null, expires_at timestamptz not null
);
