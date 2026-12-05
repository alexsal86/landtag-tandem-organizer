ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS office_phone text, ADD COLUMN IF NOT EXISTS mobile_phone text;
GRANT SELECT (office_phone, mobile_phone) ON public.profiles TO authenticated;
GRANT UPDATE (office_phone, mobile_phone) ON public.profiles TO authenticated;