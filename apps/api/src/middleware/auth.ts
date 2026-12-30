import { Request, Response, NextFunction } from 'express';
import { UserRole, AuthUser } from '@gatimaan/shared';
import { prisma } from '../db/client.js';

// Extend Express Request interface to include authenticated user context
/* eslint-disable @typescript-eslint/no-namespace */
export interface AuthData {
  userId?: string | null;
  sessionId?: string | null;
  sessionClaims?: Record<string, unknown> | null;
  claims?: Record<string, unknown> | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: (() => AuthData) | AuthData;
      user?: AuthUser;
    }
  }
}
/* eslint-enable @typescript-eslint/no-namespace */

/**
 * Safely extracts auth data object from request by calling req.auth() if available.
 */
export function getAuthContext(req: Request): AuthData | undefined {
  if (typeof req.auth === 'function') {
    return req.auth();
  }
  return req.auth;
}

/**
 * Safely extracts the authoritative role from Clerk verified session claims.
 * Clerk publicMetadata.role is the source of truth. Defaults to CUSTOMER.
 */
export function extractRoleFromAuth(auth?: AuthData | (() => AuthData)): UserRole {
  if (!auth) {
    return UserRole.CUSTOMER;
  }

  const authData = typeof auth === 'function' ? auth() : auth;
  const claims = (authData.sessionClaims || authData.claims) as Record<string, unknown> | undefined | null;

  const metadata = claims?.metadata as Record<string, unknown> | undefined;
  const publicMetadata = claims?.publicMetadata as Record<string, unknown> | undefined;

  const rawRole =
    (metadata?.role as string | undefined) ||
    (publicMetadata?.role as string | undefined) ||
    (claims?.role as string | undefined);

  if (typeof rawRole === 'string') {
    const normalized = rawRole.toUpperCase();
    if (normalized === UserRole.ADMIN) {
      return UserRole.ADMIN;
    }
    if (normalized === UserRole.OPERATOR) {
      return UserRole.OPERATOR;
    }
  }

  return UserRole.CUSTOMER;
}

/**
 * Middleware: Requires a valid authenticated Clerk session.
 * Returns HTTP 401 if unauthenticated.
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuthContext(req);
  const userId = auth?.userId;

  if (!userId) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Authentication required. Please provide a valid session token.',
    });
    return;
  }

  next();
}

/**
 * Middleware: Requires the authenticated user to possess an allowed role.
 * Returns HTTP 403 if the user lacks the required role.
 */
export function requireRole(allowedRoles: UserRole | UserRole[]) {
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];

  return (req: Request, res: Response, next: NextFunction): void => {
    const auth = getAuthContext(req);
    const userId = auth?.userId;

    if (!userId) {
      res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication required.',
      });
      return;
    }

    const currentRole = extractRoleFromAuth(auth);

    if (!roles.includes(currentRole)) {
      res.status(403).json({
        error: 'Forbidden',
        message: `Access denied. Required role: [${roles.join(', ')}], Current role: ${currentRole}`,
      });
      return;
    }

    next();
  };
}

/**
 * Synchronizes the verified Clerk user identity with the local PostgreSQL `users` table.
 * Authoritative role and identity come directly from Clerk claims.
 */
export async function syncUserRecord(auth: NonNullable<AuthData | (() => AuthData)>): Promise<AuthUser> {
  const authData = typeof auth === 'function' ? auth() : auth;
  const clerkUserId = authData.userId;
  if (!clerkUserId) {
    throw new Error('Cannot sync user without a valid clerkUserId');
  }

  const claims = authData.sessionClaims || authData.claims;
  const email = (
    (claims?.email as string | undefined) ||
    (claims?.primary_email_address as string | undefined) ||
    (claims?.email_address as string | undefined) ||
    `${clerkUserId}@clerk.user`
  ).trim().toLowerCase();

  const name =
    (claims?.name as string | undefined) ||
    (claims?.full_name as string | undefined) ||
    (claims?.first_name ? `${claims.first_name} ${claims.last_name || ''}`.trim() : null);

  const rawPhone =
    (claims?.phone_number as string | undefined) ||
    (claims?.primary_phone_number as string | undefined) ||
    null;
  const phone = rawPhone && /^\+?[0-9]{10,15}$/.test(rawPhone.trim()) ? rawPhone.trim() : null;

  const authoritativeRole = extractRoleFromAuth(authData);

  const byClerkId = await prisma.user.findUnique({
    where: { clerkUserId },
  });

  if (byClerkId) {
    const updated = await prisma.user.update({
      where: { id: byClerkId.id },
      data: {
        email,
        name,
        role: authoritativeRole,
        ...(phone && !byClerkId.phone ? { phone } : {}),
      },
    });
    return {
      id: updated.id,
      clerkUserId: updated.clerkUserId!,
      email: updated.email,
      name: updated.name,
      phone: updated.phone,
      role: authoritativeRole,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  const byEmail = await prisma.user.findUnique({
    where: { email },
  });

  if (byEmail) {
    if (byEmail.clerkUserId && byEmail.clerkUserId !== clerkUserId) {
      throw new Error(`Email is already linked to another user: ${email}`);
    }
    const updated = await prisma.user.update({
      where: { id: byEmail.id },
      data: { clerkUserId, name, role: authoritativeRole },
    });
    return {
      id: updated.id,
      clerkUserId: updated.clerkUserId!,
      email: updated.email,
      name: updated.name,
      phone: updated.phone,
      role: authoritativeRole,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  const created = await prisma.user.create({
    data: {
      clerkUserId,
      email,
      name,
      role: authoritativeRole,
    },
  });

  return {
    id: created.id,
    clerkUserId: created.clerkUserId!,
    email: created.email,
    name: created.name,
    phone: created.phone,
    role: authoritativeRole,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  };
}

/**
 * Middleware: Lazily synchronizes the authenticated user to PostgreSQL and attaches req.user.
 */
export async function syncUserMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const auth = getAuthContext(req);
  if (!auth?.userId) {
    next();
    return;
  }

  try {
    req.user = await syncUserRecord(auth);
    next();
  } catch (error) {
    console.error('[Auth Sync Error]:', error);
    res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to synchronize local user identity.',
    });
  }
}

