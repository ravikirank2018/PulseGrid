import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { loadConfig } from '../config.js';
import { UserModel } from '../models.js';
import { AppError } from '../utils/errors.js';
import type { UserRole } from '../../shared/types.js';

export const AUTH_COOKIE_NAME = 'curriculum_os_token';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  iss: string;
}

export function signAuthToken(user: AuthenticatedUser): string {
  const config = loadConfig();
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    config.jwtSecret,
    {
      expiresIn: `${config.sessionTtlHours}h`,
      issuer: config.jwtIssuer,
    }
  );
}

export function setAuthCookie(res: Response, token: string): void {
  const config = loadConfig();
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: config.sessionTtlHours * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  if (cookies && cookies[AUTH_COOKIE_NAME]) {
    return cookies[AUTH_COOKIE_NAME]!;
  }
  return null;
}

export async function requireAuth(
  req: AuthedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }

    const config = loadConfig();
    let payload: JwtPayload;
    try {
      payload = jwt.verify(token, config.jwtSecret, {
        issuer: config.jwtIssuer,
      }) as JwtPayload;
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Session token is invalid or expired.');
    }

    const user = await UserModel.findById(payload.sub)
      .select('email name role avatarUrl')
      .lean();
    if (!user) {
      throw new AppError(401, 'USER_NOT_FOUND', 'Account no longer exists.');
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl || undefined,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required.'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `This action requires one of the following roles: ${allowedRoles.join(', ')}.`
        )
      );
      return;
    }
    next();
  };
}
