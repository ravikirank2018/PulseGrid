import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  port: number;
  clientOrigin: string;
  mongoUri: string;
  mongoDbName: string;
  useInMemoryDb: boolean;
  jwtSecret: string;
  jwtIssuer: string;
  sessionTtlHours: number;
  cookieSecure: boolean;
  googleClientId: string;
  adminContactEmail: string;
}

export function isPlaceholderMongoUri(uri: string): boolean {
  return (
    !uri ||
    uri.includes('<ATLAS_DB_USERNAME>') ||
    uri.includes('<ATLAS_DB_PASSWORD>') ||
    uri.includes('<CLUSTER_HOST>')
  );
}

export function isPlaceholderJwtSecret(secret: string): boolean {
  return (
    !secret ||
    secret.length < 16 ||
    secret.startsWith('replace-with-a-strong-random-secret')
  );
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const port = Number(process.env.PORT ?? '4000');
  const clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
  const mongoUri = (process.env.MONGODB_URI ?? '').trim();
  const rawDbName = (process.env.MONGODB_DB_NAME ?? 'curriculum_os').trim();
  if (!rawDbName || /[\s/\\."$*<>:|?]/.test(rawDbName)) {
    throw new Error(
      `Invalid MONGODB_DB_NAME "${rawDbName}". MongoDB database names cannot contain spaces or special characters (use e.g. curriculum_os).`
    );
  }
  const mongoDbName = rawDbName;
  const useInMemoryDb = process.env.USE_IN_MEMORY_DB === 'true';
  const jwtSecret = (process.env.JWT_SECRET ?? '').trim();
  const jwtIssuer = (process.env.JWT_ISSUER ?? 'curriculum-os').trim();
  const sessionTtlHours = Number(process.env.SESSION_TTL_HOURS ?? '24');
  const cookieSecure = process.env.COOKIE_SECURE === 'true';
  const googleClientId = (
    process.env.GOOGLE_CLIENT_ID ??
    process.env.VITE_GOOGLE_CLIENT_ID ??
    ''
  ).trim();
  const adminContactEmail = (
    process.env.ADMIN_CONTACT_EMAIL ??
    process.env.VITE_ADMIN_CONTACT_EMAIL ??
    ''
  ).trim();

  const resolvedJwtSecret = isPlaceholderJwtSecret(jwtSecret)
    ? nodeEnv === 'production'
      ? ''
      : 'dev-only-curriculum-os-secret-change-in-env-before-production'
    : jwtSecret;

  if (nodeEnv === 'production' && !resolvedJwtSecret) {
    throw new Error(
      'JWT_SECRET must be set to a strong random value (32+ chars) in production.'
    );
  }

  return {
    nodeEnv,
    port: Number.isFinite(port) && port > 0 ? port : 4000,
    clientOrigin,
    mongoUri,
    mongoDbName,
    useInMemoryDb,
    jwtSecret: resolvedJwtSecret,
    jwtIssuer,
    sessionTtlHours:
      Number.isFinite(sessionTtlHours) && sessionTtlHours > 0
        ? sessionTtlHours
        : 24,
    cookieSecure,
    googleClientId,
    adminContactEmail,
  };
}
