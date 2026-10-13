export async function assertRuntimeRole(client) {
  const { rows } = await client.query(`SELECT r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls
    OR has_database_privilege(current_user, current_database(), 'CREATE')
    OR has_schema_privilege(current_user, 'public', 'CREATE')
    OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND pg_has_role(current_user, c.relowner, 'USAGE')) AS unsafe
    FROM pg_roles r WHERE r.rolname = current_user`);
  if (rows[0]?.unsafe !== false) throw new Error('Application database role must have DML permissions only; administrative or schema-owner credentials are forbidden');
}
