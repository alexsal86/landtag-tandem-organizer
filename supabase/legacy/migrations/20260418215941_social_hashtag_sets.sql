CREATE TABLE IF NOT EXISTS public.social_hashtag_sets (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL,
  created_by UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  hashtags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  channel_slug TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.social_hashtag_sets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Tenant members can view hashtag sets"
  ON public.social_hashtag_sets FOR SELECT
  USING (tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid()));

CREATE POLICY "Tenant members can insert hashtag sets"
  ON public.social_hashtag_sets FOR INSERT
  WITH CHECK (
    tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    AND created_by = auth.uid()
  );

CREATE POLICY "Tenant members can update hashtag sets"
  ON public.social_hashtag_sets FOR UPDATE
  USING (tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid()));

CREATE POLICY "Tenant members can delete hashtag sets"
  ON public.social_hashtag_sets FOR DELETE
  USING (tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid()));

CREATE INDEX IF NOT EXISTS idx_social_hashtag_sets_tenant ON public.social_hashtag_sets(tenant_id);

CREATE TRIGGER trg_social_hashtag_sets_updated_at
  BEFORE UPDATE ON public.social_hashtag_sets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.social_content_items
  ADD COLUMN IF NOT EXISTS appointment_id UUID,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_social_content_items_appointment ON public.social_content_items(appointment_id);
CREATE INDEX IF NOT EXISTS idx_social_content_items_scheduled ON public.social_content_items(scheduled_for) WHERE scheduled_for IS NOT NULL;

ALTER TABLE public.social_content_variants
  ADD COLUMN IF NOT EXISTS publish_link TEXT,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
