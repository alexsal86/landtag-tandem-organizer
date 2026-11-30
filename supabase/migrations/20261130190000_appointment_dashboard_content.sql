ALTER TABLE public.appointments
  ADD COLUMN dashboard_contribution_minutes integer
    CHECK (dashboard_contribution_minutes BETWEEN 1 AND 1440),
  ADD COLUMN dashboard_dress_code text
    CHECK (dashboard_dress_code IN ('Sakko', 'Sakko ohne Krawatte', 'Anzug mit Krawatte', 'Business Casual', 'Leger')),
  ADD COLUMN dashboard_key_points jsonb
    CHECK (
      dashboard_key_points IS NULL
      OR CASE WHEN jsonb_typeof(dashboard_key_points) = 'array'
        THEN jsonb_array_length(dashboard_key_points) <= 5
        ELSE false END
    );
