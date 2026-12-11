import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  ADMIN_URL: z.url(),
  KEYCLOAK_PUBLIC_URL: z.url(),
  KEYCLOAK_INTERNAL_URL: z.url(),
  KEYCLOAK_REALM: z.string().min(1),
  KEYCLOAK_CLIENT_ID: z.string().min(1),
  KEYCLOAK_CLIENT_SECRET: z.string().min(1),
  KEYCLOAK_SERVICE_CLIENT_ID: z.string().min(1),
  KEYCLOAK_SERVICE_CLIENT_SECRET: z.string().min(1),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(8),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('me-central-1'),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().default(1025),
  /** Production SMTP (e.g. Amazon SES, Microsoft 365). Leave empty for Mailpit locally. */
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  /** true = implicit TLS (port 465). With false, STARTTLS is used when the server offers it. */
  SMTP_SECURE: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  MAIL_FROM: z.string().default('SWB Back Office <no-reply@swb.local>'),
  /** Tenant used when no tenant claims the request's host name. Leave empty in production so unknown hosts are refused. */
  DEFAULT_TENANT_CODE: z.string().optional(),
  /** Gotenberg (HTML → PDF) for generated documents. */
  GOTENBERG_URL: z.url().optional(),

  // ---- Customer portal (Phase 3)
  /** Public URL of the customer portal; tenants may override it with Settings → portal URL. */
  PORTAL_URL: z.url().default('http://localhost:3200'),
  /** Keycloak realm and client for customers (self-registration, email verification). */
  KEYCLOAK_CUSTOMER_REALM: z.string().min(1).default('customer'),
  KEYCLOAK_PORTAL_CLIENT_ID: z.string().min(1).default('portal'),
  KEYCLOAK_PORTAL_CLIENT_SECRET: z.string().min(1),
  /** Card payments: "test" is a built-in simulated gateway for development and UAT only. */
  PAYMENT_GATEWAY: z.enum(['test', 'none']).default('test'),
  /** Signs gateway callbacks. Use a long random value outside local development. */
  PAYMENT_SIGNING_SECRET: z.string().min(16),
});

export type AppConfig = z.infer<typeof schema>;

function load(): AppConfig {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment configuration:\n' + z.prettifyError(parsed.error));
    process.exit(1);
  }
  return parsed.data;
}

export const config = load();
