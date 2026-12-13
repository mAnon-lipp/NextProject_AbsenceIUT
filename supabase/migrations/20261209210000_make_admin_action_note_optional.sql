ALTER TABLE public.absence_admin_action
  ALTER COLUMN note DROP NOT NULL,
  DROP CONSTRAINT absence_admin_action_note_check;

ALTER TABLE public.absence_admin_action
  ADD CONSTRAINT absence_admin_action_note_optional_check
  CHECK (note IS NULL OR length(btrim(note)) > 0);
