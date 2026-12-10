create table if not exists playground_interest (
    id_hash         text primary key,
    email           text,
    note            text,
    consent_version text not null,
    created_at      timestamptz not null
);

create unique index if not exists playground_interest_email_unique
    on playground_interest (email) where email is not null;

create index if not exists playground_interest_created_at
    on playground_interest (created_at);

create table if not exists playground_visit_day (
    day          date not null,
    visitor_hash text not null,
    first_seen   timestamptz not null,
    primary key (day, visitor_hash)
);
