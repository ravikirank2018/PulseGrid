import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { loadConfig } from '../config.js';
import { UserModel } from '../models.js';
import {
  type AuthedRequest,
  clearAuthCookie,
  requireAuth,
  requireRole,
  setAuthCookie,
  signAuthToken,
} from '../middleware/auth.js';
import { recordAudit } from '../services/audit.js';
import { AppError } from '../utils/errors.js';
import {
  LoginSchema,
  RegisterSchema,
  UpdateUserRoleSchema,
} from '../utils/validation.js';
import type { UserRole } from '../../shared/types.js';

export const authRouter = Router();

const GoogleAuthSchema = z.object({
  credential: z.string().trim().min(20, 'Google ID token is required.'),
});

// Public endpoint so the login screen adapts dynamically to configured providers.
authRouter.get('/config', (_req, res) => {
  const config = loadConfig();
  res.json({
    googleEnabled: Boolean(config.googleClientId),
    googleClientId: config.googleClientId || null,
    adminContactEmail: config.adminContactEmail || null,
  });
});

authRouter.post('/register', async (req, res, next) => {
  try {
    const parsed = RegisterSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const existing = await UserModel.findOne({ email }).lean();
    if (existing) {
      throw new AppError(
        409,
        'EMAIL_EXISTS',
        'An account with this email already exists.'
      );
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    // Self-registration always assigns lowest-privilege role (AUTHOR).
    // Privileged roles can only be granted by an ADMIN.
    const role: UserRole = 'AUTHOR';
    const user = await UserModel.create({
      email,
      name: parsed.name,
      passwordHash,
      authProvider: 'local',
      role,
    });

    const authUser = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl || undefined,
    };

    const token = signAuthToken(authUser);
    setAuthCookie(res, token);

    await recordAudit({
      actor: authUser,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: authUser.id,
      details: { assignedRole: role, provider: 'local' },
    });

    res.status(201).json({ user: authUser, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = LoginSchema.parse(req.body);
    const email = parsed.email.toLowerCase();

    const user = await UserModel.findOne({ email });
    if (!user) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password.'
      );
    }

    if (!user.passwordHash) {
      throw new AppError(
        401,
        'USE_GOOGLE_LOGIN',
        'This account uses Google Sign-In. Please continue with Google.'
      );
    }

    const ok = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!ok) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password.'
      );
    }

    const authUser = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl || undefined,
    };

    const token = signAuthToken(authUser);
    setAuthCookie(res, token);

    await recordAudit({
      actor: authUser,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: authUser.id,
      details: { provider: 'local' },
    });

    res.json({ user: authUser, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/google', async (req, res, next) => {
  try {
    const config = loadConfig();
    if (!config.googleClientId) {
      throw new AppError(
        503,
        'GOOGLE_AUTH_NOT_CONFIGURED',
        'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and VITE_GOOGLE_CLIENT_ID in .env and restart the server.'
      );
    }

    const parsed = GoogleAuthSchema.parse(req.body);
    const client = new OAuth2Client(config.googleClientId);

    let payload;
    try {
      const ticket = await client.verifyIdToken({
        idToken: parsed.credential,
        audience: config.googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new AppError(
        401,
        'INVALID_GOOGLE_TOKEN',
        'Google authentication token could not be verified. Please try again.'
      );
    }

    if (!payload || !payload.email || !payload.sub) {
      throw new AppError(
        401,
        'INVALID_GOOGLE_PROFILE',
        'Google account did not return a valid email identity.'
      );
    }

    if (!payload.email_verified) {
      throw new AppError(
        403,
        'GOOGLE_EMAIL_UNVERIFIED',
        'Your Google email address must be verified before signing in.'
      );
    }

    const email = payload.email.toLowerCase();
    let user = await UserModel.findOne({
      $or: [{ googleId: payload.sub }, { email }],
    });

    let isNew = false;
    if (!user) {
      user = await UserModel.create({
        email,
        name: payload.name?.trim() || email.split('@')[0],
        passwordHash: '',
        authProvider: 'google',
        googleId: payload.sub,
        avatarUrl: payload.picture ?? '',
        role: 'AUTHOR',
      });
      isNew = true;
    } else if (!user.googleId) {
      user.googleId = payload.sub;
      if (payload.picture && !user.avatarUrl) {
        user.avatarUrl = payload.picture;
      }
      await user.save();
    }

    const authUser = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl || undefined,
    };

    const token = signAuthToken(authUser);
    setAuthCookie(res, token);

    await recordAudit({
      actor: authUser,
      action: isNew ? 'USER_REGISTERED' : 'USER_LOGIN',
      entityType: 'User',
      entityId: authUser.id,
      details: { provider: 'google', assignedRole: user.role },
    });

    res.status(isNew ? 201 : 200).json({ user: authUser, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.get(
  '/users',
  requireAuth,
  requireRole('ADMIN'),
  async (_req, res, next) => {
    try {
      const users = await UserModel.find()
        .select('email name role authProvider avatarUrl createdAt updatedAt')
        .sort({ createdAt: 1 })
        .lean();
      res.json({
        users: users.map((u) => ({
          id: u._id.toString(),
          email: u.email,
          name: u.name,
          role: u.role,
          authProvider: u.authProvider ?? 'local',
          avatarUrl: u.avatarUrl || undefined,
          createdAt: u.createdAt.toISOString(),
          updatedAt: u.updatedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

authRouter.patch(
  '/users/:id/role',
  requireAuth,
  requireRole('ADMIN'),
  async (req: AuthedRequest, res, next) => {
    try {
      const parsed = UpdateUserRoleSchema.parse(req.body);
      const userId = String(req.params.id);
      const target = await UserModel.findById(userId);
      if (!target) {
        throw new AppError(404, 'USER_NOT_FOUND', 'User not found.');
      }

      const previousRole = target.role;
      target.role = parsed.role;
      await target.save();

      await recordAudit({
        actor: req.user!,
        action: 'USER_ROLE_UPDATED',
        entityType: 'User',
        entityId: target._id.toString(),
        details: { previousRole, newRole: parsed.role, targetEmail: target.email },
      });

      res.json({
        user: {
          id: target._id.toString(),
          email: target.email,
          name: target.name,
          role: target.role,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);
