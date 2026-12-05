ALTER TABLE public.appointment_requests
  ADD COLUMN IF NOT EXISTS urgent_override boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.appointment_requests.urgent_override IS
  'Manuell als eilig markiert; die automatische Dringlichkeit ergibt sich weiterhin aus Termin und Rückmeldefrist.';
