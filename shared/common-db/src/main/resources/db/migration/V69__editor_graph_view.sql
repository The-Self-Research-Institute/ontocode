create table graph_view (
    id                 text primary key,
    share_code         text not null,
    project_id         text not null,
    name               text,
    created_by_user_id text not null,
    state_json         jsonb not null,
    created_at         timestamptz not null default now()
);

create unique index graph_view_share_code on graph_view (share_code);
create index graph_view_project on graph_view (project_id);
