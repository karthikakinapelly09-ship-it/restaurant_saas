import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../../utils/appError.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const UPLOADS_ROOT_DIR = path.resolve(currentDir, '../../../uploads');

const MAX_MENU_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB decoded

export type AllowedMenuImageMimeType = 'image/webp' | 'image/jpeg' | 'image/png';

const MIME_TO_EXT: Record<AllowedMenuImageMimeType, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

function matchesImageMagicBytes(buffer: Buffer, mimeType: AllowedMenuImageMimeType): boolean {
  if (buffer.length < 12) {
    return false;
  }

  switch (mimeType) {
    case 'image/webp':
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
  }
}

function sanitizeBaseName(fileName: string): string {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const slug = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'menu-item';
}

export interface SaveMenuImageInput {
  restaurantId: string;
  fileName: string;
  mimeType: AllowedMenuImageMimeType;
  dataBase64: string;
}

export interface SaveMenuImageResult {
  relativePath: string;
  fileName: string;
  mimeType: AllowedMenuImageMimeType;
  sizeBytes: number;
}

export async function saveRestaurantMenuImage(
  input: SaveMenuImageInput,
): Promise<SaveMenuImageResult> {
  const stripped = input.dataBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '').trim();
  if (!stripped || !/^[A-Za-z0-9+/=]+$/.test(stripped)) {
    throw new AppError('Invalid base64 image payload', 400, 'INVALID_IMAGE_FILE');
  }

  const buffer = Buffer.from(stripped, 'base64');
  if (buffer.length === 0) {
    throw new AppError('Image file cannot be empty', 400, 'INVALID_IMAGE_FILE');
  }
  if (buffer.length > MAX_MENU_IMAGE_BYTES) {
    throw new AppError('Image exceeds the 2 MB maximum upload size', 400, 'IMAGE_TOO_LARGE');
  }

  if (!matchesImageMagicBytes(buffer, input.mimeType)) {
    throw new AppError(
      'Uploaded file contents do not match the declared image format',
      400,
      'INVALID_IMAGE_FILE',
    );
  }

  const ext = MIME_TO_EXT[input.mimeType];
  const safeStem = sanitizeBaseName(input.fileName);
  const storedFileName = `${safeStem}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const tenantDir = path.resolve(UPLOADS_ROOT_DIR, 'menu', input.restaurantId);
  await fs.mkdir(tenantDir, { recursive: true });

  const destPath = path.resolve(tenantDir, storedFileName);
  await fs.writeFile(destPath, buffer);

  return {
    relativePath: `/uploads/menu/${input.restaurantId}/${storedFileName}`,
    fileName: storedFileName,
    mimeType: input.mimeType,
    sizeBytes: buffer.length,
  };
}
