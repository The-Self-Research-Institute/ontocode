
create table if not exists sci2code_submission (
    id                  text primary key,
    zotero_user_id      text not null,
    zotero_username     text,
    work_package_id     text not null unique,
    work_package_url    text,
    title               text,
    feature_area        text,
    doi                 text,
    attachment_uploaded boolean,
    created_at          timestamptz not null
);

create index if not exists sci2code_submission_user
    on sci2code_submission (zotero_user_id, created_at desc);

create index if not exists sci2code_submission_created_at
    on sci2code_submission (created_at);