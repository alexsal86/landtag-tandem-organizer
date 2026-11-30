-- The preceding migration creates contacts, RLS, and the appointment link.
-- Add the fields from this revision without replacing the table or its data.
ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS organization text,
  ADD COLUMN IF NOT EXISTS position text;
