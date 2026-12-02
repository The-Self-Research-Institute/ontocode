update history_change h
set user_id = u.id
from app_user u
where not h.draft
  and h.user_id like '%@%'
  and lower(h.user_id) = lower(u.email);

update rollback_audit r
set reverted_by_user_id = u.id
from app_user u
where r.reverted_by_user_id like '%@%'
  and lower(r.reverted_by_user_id) = lower(u.email);

update undo_intent i
set actor = u.id
from app_user u
where i.actor like '%@%'
  and lower(i.actor) = lower(u.email);
