ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS witnesses TEXT,
  ADD COLUMN IF NOT EXISTS desired_outcome TEXT;
