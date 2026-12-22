import { z } from 'zod';

export const QR_TOKEN_REGEX = /^[a-zA-Z0-9_-]{16,128}$/;

export function emptyStringToNull(val: unknown): unknown {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return val;
}

export function nullableTrimmedString(minLength: number, maxLength: number) {
  return z.preprocess(
    emptyStringToNull,
    z.string().min(minLength).max(maxLength).nullable().optional(),
  );
}

function isSafeMenuAssetPath(val: string): boolean {
  if (!val.startsWith('/images/') && !val.startsWith('/uploads/')) {
    return false;
  }
  if (val.startsWith('//') || val.includes('\\') || val.includes('..')) {
    return false;
  }
  return /^\/(images|uploads)\/[a-zA-Z0-9/_\-.]+$/.test(val);
}

export function nullableHttpUrlSchema(maxLength = 500) {
  return z.preprocess(
    emptyStringToNull,
    z
      .string()
      .max(maxLength)
      .refine(
        (val) => {
          if (isSafeMenuAssetPath(val)) {
            return true;
          }
          try {
            const parsed = new URL(val);
            return parsed.protocol === 'http:' || parsed.protocol === 'https:';
          } catch {
            return false;
          }
        },
        { message: 'URL must be a valid http/https URL or /images/ asset path' },
      )
      .nullable()
      .optional(),
  );
}
