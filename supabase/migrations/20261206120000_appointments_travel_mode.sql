-- Verkehrsmittel je Termin: „car“ (Auto, Standard) oder „train“ (Bahn).
-- Die Fahrtzeit-Schätzung und die Fahrtzeit-Brücke richten sich danach.
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS travel_mode text NOT NULL DEFAULT 'car';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_travel_mode_check'
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_travel_mode_check
      CHECK (travel_mode IN ('car', 'train'));
  END IF;
END $$;
