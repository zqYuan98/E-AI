-- A new watch cannot discard pending personal items from the assigned area.
ALTER TABLE access_brief_preferences ADD COLUMN watch_since timestamptz;
