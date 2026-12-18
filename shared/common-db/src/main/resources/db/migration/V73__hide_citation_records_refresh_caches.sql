delete from top_level_class_cache;

update ontology_file
set metadata = metadata - 'counts' - 'classCount' - 'individualCount' - 'cacheComplete'
where jsonb_typeof(metadata) = 'object'
  and metadata ? 'individualCount'
  and jsonb_typeof(metadata -> 'individualCount') = 'number'
  and (metadata ->> 'individualCount')::numeric > 0;
