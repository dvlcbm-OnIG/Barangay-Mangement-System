SELECT jsonb_pretty(jsonb_build_object(
  'public_relations', coalesce((
    SELECT jsonb_agg(jsonb_build_object('name', table_name, 'type', table_type) ORDER BY table_name)
    FROM information_schema.tables
    WHERE table_schema = 'public'
  ), '[]'::jsonb),
  'columns', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'table', table_name, 'column', column_name, 'type', data_type,
      'nullable', is_nullable, 'default', column_default
    ) ORDER BY table_name, ordinal_position)
    FROM information_schema.columns
    WHERE table_schema = 'public'
  ), '[]'::jsonb),
  'constraints', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'table', conrelid::regclass::text, 'name', conname,
      'definition', pg_get_constraintdef(oid)
    ) ORDER BY conrelid::regclass::text, conname)
    FROM pg_constraint
    WHERE connamespace = 'public'::regnamespace
  ), '[]'::jsonb),
  'row_level_security', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'table', c.relname, 'enabled', c.relrowsecurity, 'forced', c.relforcerowsecurity
    ) ORDER BY c.relname)
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
  ), '[]'::jsonb),
  'policies', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'table', tablename, 'name', policyname, 'command', cmd,
      'roles', roles, 'using', qual, 'check', with_check
    ) ORDER BY tablename, policyname)
    FROM pg_policies
    WHERE schemaname = 'public'
  ), '[]'::jsonb)
));
