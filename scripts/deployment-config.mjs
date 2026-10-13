// This module is shared by the server and deployment tools. Never include secret
// values or a database URL in validation errors.
export const DEVELOPMENT_JWT_SECRET = 'rosharan-palanaeum-fallback-dev-secret-42';
const placeholder = /replace[_ -]?with|change[_ -]?me|placeholder|secret_pass|fallback|example|your[_ -]?(secret|password)|^password$|^secret$/i;

export function requireSecret(value, name, minimum = 32) {
  if (typeof value !== 'string' || value.length < minimum || value.trim() !== value || placeholder.test(value)) {
    throw new Error(`${name} must be a non-placeholder secret of at least ${minimum} characters`);
  }
  return value;
}

export function jwtSecret(env = process.env, production = env.NODE_ENV !== 'development') {
  if (production) return requireSecret(env.JWT_SECRET, 'JWT_SECRET');
  return env.JWT_SECRET || DEVELOPMENT_JWT_SECRET;
}

export function databaseUrl(value, name = 'DATABASE_URL', production = process.env.NODE_ENV !== 'development') {
  const invalid = () => new Error(`${name} must be a complete PostgreSQL URL with URI-encoded credentials and a non-placeholder password`);
  try {
    if (typeof value !== 'string' || /\s/.test(value)) throw invalid();
    const match = /^postgres(?:ql)?:\/\/([^/?#]+)\/([^/?#]+)(?:\?[^#]*)?$/.exec(value);
    if (!match) throw invalid();
    const auth = /^([^:@]+):([^@:/?#\[\]\\]+)@(.+)$/.exec(match[1]);
    if (!auth || /%(?![a-f\d]{2})/i.test(value)) throw invalid();
    const parsed = new URL(value);
    if (!parsed.hostname || !decodeURIComponent(parsed.username) || !decodeURIComponent(parsed.pathname.slice(1))) throw invalid();
    // pg accepts connection settings in the query string, including credentials
    // and host overrides. Restrict these to TLS settings so validation cannot be bypassed.
    for (const key of parsed.searchParams.keys()) {
      if (!['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'].includes(key)) throw invalid();
    }
    const password = decodeURIComponent(parsed.password);
    if (production) requireSecret(password, name, 16);
    else if (!password) throw invalid();
    return value;
  } catch { throw invalid(); }
}

export function runtimeConfig(env = process.env) {
  return { secret: jwtSecret(env, true), connectionString: databaseUrl(env.DATABASE_URL, 'DATABASE_URL', true) };
}
