import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, '../../../../.env');

// Load monorepo root .env if present (safe in production where env vars are injected)
dotenv.config({ path: rootEnvPath });

export const DEV_FALLBACK_JWT_SECRET = 'dev-only-jwt-secret-change-in-production-32chars';

const KNOWN_PLACEHOLDER_SECRETS = new Set<string>([
  DEV_FALLBACK_JWT_SECRET,
  'replace_with_a_strong_random_secret_at_least_32_chars',
  'changeme_changeme_changeme_changeme',
]);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(4000),
    CLIENT_URL: z.string().url().optional(),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (val) => val.startsWith('postgresql://') || val.startsWith('postgres://'),
        'DATABASE_URL must be a PostgreSQL connection string',
      ),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').optional(),
    JWT_EXPIRES_IN: z.string().min(1).default('12h'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.JWT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET is required in production',
        });
      } else if (
        KNOWN_PLACEHOLDER_SECRETS.has(data.JWT_SECRET) ||
        new Set(data.JWT_SECRET).size < 8
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET in production cannot use a development/placeholder or weak secret',
        });
      }

      if (!data.CLIENT_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CLIENT_URL'],
          message: 'CLIENT_URL must be explicitly configured in production',
        });
      }
    }
  });

export function validateEnvironment(rawEnv: Record<string, string | undefined>) {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const formattedErrors = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formattedErrors}`);
  }

  return {
    ...parsed.data,
    CLIENT_URL: parsed.data.CLIENT_URL ?? 'http://localhost:5173',
    JWT_SECRET: parsed.data.JWT_SECRET ?? DEV_FALLBACK_JWT_SECRET,
    isDevelopment: parsed.data.NODE_ENV === 'development',
    isProduction: parsed.data.NODE_ENV === 'production',
    isTest: parsed.data.NODE_ENV === 'test',
  } as const;
}

const validated = validateEnvironment(process.env);

if (process.env.JWT_SECRET === undefined && validated.isDevelopment) {
  console.warn(
    '[API] Warning: JWT_SECRET not set in .env; using development-only fallback secret.',
  );
}

export const env = validated;
