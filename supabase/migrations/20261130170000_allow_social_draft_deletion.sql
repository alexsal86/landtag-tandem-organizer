CREATE POLICY social_content_items_delete_own_draft
ON public.social_content_items
FOR DELETE TO authenticated
USING (
  workflow_status IN ('idea', 'draft')
  AND approval_state IN ('draft', 'rejected')
  AND published_at IS NULL
  AND public.has_active_tenant_role((SELECT auth.uid()), tenant_id, ARRAY['mitarbeiter'])
  AND EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.user_id = (SELECT auth.uid())
      AND profile.tenant_id = social_content_items.tenant_id
      AND profile.id IN (social_content_items.created_by, social_content_items.responsible_user_id)
  )
);
