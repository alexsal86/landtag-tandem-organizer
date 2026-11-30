-- Create a default meeting template with standard agenda items
INSERT INTO public.meeting_templates (
  name, 
  description, 
  user_id, 
  template_items
)
SELECT
  'Standard Meeting Template',
  'Standard-Agenda für alle Meetings',
  owner.id,
  '[
    {
      "title": "Begrüßung",
      "description": null,
      "order_index": 0,
      "children": []
    },
    {
      "title": "Aktuelles aus dem Landtag",
      "description": null,
      "order_index": 1,
      "children": []
    },
    {
      "title": "Politische Schwerpunktthemen & Projekte",
      "description": null,
      "order_index": 2,
      "children": []
    },
    {
      "title": "Wahlkreisarbeit",
      "description": null,
      "order_index": 3,
      "children": []
    },
    {
      "title": "Kommunikation & Öffentlichkeitsarbeit",
      "description": null,
      "order_index": 4,
      "children": []
    },
    {
      "title": "Organisation & Bürointerna",
      "description": null,
      "order_index": 5,
      "children": []
    },
    {
      "title": "Verschiedenes",
      "description": null,
      "order_index": 6,
      "children": []
    }
  ]'::jsonb
FROM auth.users AS owner
WHERE NOT EXISTS (
  SELECT 1 FROM public.meeting_templates WHERE name = 'Standard Meeting Template'
)
ORDER BY owner.created_at, owner.id
LIMIT 1
ON CONFLICT DO NOTHING;
