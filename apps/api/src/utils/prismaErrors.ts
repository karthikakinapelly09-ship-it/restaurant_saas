import { Prisma } from '@prisma/client';

export function isPrismaKnownError(
  error: unknown,
  code: 'P2002' | 'P2003' | 'P2025',
): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}
