create table raw_update_intent (
    id             text primary key,
    project_id     text not null,
    actor          text,
    username       text,
    draft          boolean not null default false,
    graph_uri      text not null,
    seeds          text not null,
    before_nt      text not null,
    stage          text not null,
    status         text not null,
    created_at     timestamptz not null,
    updated_at     timestamptz not null
);

create index raw_update_intent_status_created on raw_update_intent (status, created_at);
create index raw_update_intent_project on raw_update_intent (project_id);
