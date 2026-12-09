delete from stripe_unmatched_invoice a
 using stripe_unmatched_invoice b
 where a.invoice_id is not null and a.invoice_id = b.invoice_id and a.id > b.id;

create unique index if not exists stripe_unmatched_invoice_invoice_unique
    on stripe_unmatched_invoice (invoice_id) where invoice_id is not null;
