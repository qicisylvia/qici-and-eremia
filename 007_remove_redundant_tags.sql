DELETE FROM content_item_tags
WHERE tag_id IN (SELECT id FROM tags WHERE name IN ('未来计划', '共同回忆'));

DELETE FROM calendar_event_tags
WHERE tag_id IN (SELECT id FROM tags WHERE name IN ('未来计划', '共同回忆'));

DELETE FROM tags WHERE name IN ('未来计划', '共同回忆');
