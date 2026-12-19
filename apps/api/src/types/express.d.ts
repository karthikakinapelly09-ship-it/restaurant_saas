import type { AuthenticatedStaffContext } from './index.js';

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedStaffContext;
    }
  }
}

export {};
