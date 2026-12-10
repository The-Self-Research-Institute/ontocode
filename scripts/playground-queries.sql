select date_trunc('day', created_at)::date as day, count(*) as signups, count(email) as with_email
from playground_interest group by 1 order by 1 desc;

select email, note, created_at from playground_interest where email is not null order by created_at desc;

select note, count(*) from playground_interest where note is not null group by note order by 2 desc;

select day, count(*) as unique_visitors from playground_visit_day group by day order by day desc;

select date_trunc('week', day)::date as week, count(*) as visitor_days from playground_visit_day group by 1 order by 1 desc;

delete from playground_interest where email = 'person@example.org';
