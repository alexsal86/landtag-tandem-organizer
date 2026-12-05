ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS industry text;
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS main_contact_person text;

CREATE INDEX IF NOT EXISTS idx_contacts_industry ON public.contacts(industry);
