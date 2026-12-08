ALTER TABLE public.prof
  ADD COLUMN role text NOT NULL DEFAULT 'teacher'
  CONSTRAINT prof_role_check CHECK (role IN ('teacher', 'admin'));
