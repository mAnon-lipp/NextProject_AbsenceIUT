ALTER TABLE public.auth_magic_link ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.auth_magic_link
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL PRIVILEGES ON SEQUENCE public.auth_magic_link_id_seq
  FROM PUBLIC, anon, authenticated, service_role;
