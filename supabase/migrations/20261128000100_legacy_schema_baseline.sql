-- Baseline for the schema currently present in the linked hosted project.
-- CREATE TABLE / INDEX IF NOT EXISTS preserves existing rows and objects.
-- No demo rows or legacy password changes are included.

CREATE TABLE IF NOT EXISTS public.residents (
  id SERIAL PRIMARY KEY,
  resident_id TEXT UNIQUE,
  full_name TEXT,
  birth_date DATE,
  sex TEXT,
  address TEXT,
  contact_number TEXT,
  civil_status TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.document_requests (
  id SERIAL PRIMARY KEY,
  resident_id INTEGER REFERENCES public.residents(id) ON DELETE SET NULL,
  document_type TEXT,
  date_requested DATE DEFAULT CURRENT_DATE,
  status TEXT DEFAULT 'Pending',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.officials (
  id SERIAL PRIMARY KEY,
  official_id TEXT UNIQUE,
  full_name TEXT,
  position TEXT,
  term TEXT,
  contact_number TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id SERIAL PRIMARY KEY,
  announcement_id TEXT UNIQUE,
  title TEXT,
  content TEXT,
  date_published DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.complaints (
  id SERIAL PRIMARY KEY,
  complaint_id TEXT UNIQUE,
  resident_id INTEGER REFERENCES public.residents(id) ON DELETE SET NULL,
  complainant_name TEXT NOT NULL,
  complainant_contact TEXT,
  complaint_type TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted'
    CHECK (status IN ('Submitted', 'Under Review', 'Validated', 'Resolved', 'Rejected')),
  priority TEXT NOT NULL DEFAULT 'Medium'
    CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')),
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  resolved_at TIMESTAMP
);

-- This table belongs to the legacy Express login/migration runner. It remains
-- inaccessible through the Supabase Data API; new sign-ins use auth.users.
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE,
  password TEXT,
  full_name TEXT,
  role TEXT DEFAULT 'staff',
  created_at TIMESTAMP DEFAULT NOW(),
  resident_id INTEGER UNIQUE REFERENCES public.residents(id) ON DELETE SET NULL,
  official_id INTEGER UNIQUE REFERENCES public.officials(id) ON DELETE SET NULL,
  CONSTRAINT users_one_profile_type_check
    CHECK (num_nonnulls(resident_id, official_id) <= 1)
);

-- The legacy Express migration runner uses this table. It is not Supabase's
-- supabase_migrations.schema_migrations tracking table.
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  name TEXT PRIMARY KEY,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS complaints_status_idx ON public.complaints (status);
CREATE INDEX IF NOT EXISTS complaints_priority_idx ON public.complaints (priority);
CREATE INDEX IF NOT EXISTS complaints_resident_id_idx ON public.complaints (resident_id);

ALTER TABLE public.residents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY;
