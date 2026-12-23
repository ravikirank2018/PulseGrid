import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'node:path';
import fs from 'node:fs';
import { ZodError } from 'zod';
import { loadConfig } from './config.js';
import { getDatabaseStatus } from './db.js';
import { authRouter } from './routes/auth.js';
import { programsRouter } from './routes/programs.js';
import { snapshotsRouter } from './routes/snapshots.js';
import { proposalsRouter } from './routes/proposals.js';
import { auditRouter } from './routes/audit.js';
import { facultyRouter } from './routes/faculty.js';
import { timetablesRouter } from './routes/timetables.js';
import { hubRouter, publicRouter } from './routes/hub.js';
import { assistantRouter } from './routes/assistant.js';
import { isAppError } from './utils/errors.js';

export function createApp() {
  const config = loadConfig();
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
      // Required so Google Identity Services popups can return ID tokens.
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    })
  );
  app.use(
    cors({
      origin: config.clientOrigin,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    const db = getDatabaseStatus();
    res.status(db.connected ? 200 : 503).json({
      service: 'curriculum-os-api',
      status: db.connected ? 'ok' : 'degraded',
      database: db,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/programs', programsRouter);
  app.use('/api/snapshots', snapshotsRouter);
  app.use('/api/proposals', proposalsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/faculty', facultyRouter);
  app.use('/api/timetables', timetablesRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/hub', hubRouter);
  app.use('/api/assistant', assistantRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API route not found.' },
    });
  });

  // Serve built frontend assets when dist/ exists (single-server production run).
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Centralized error handler
  app.use(
    (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
      if (isAppError(err)) {
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
            ...(err.details !== undefined ? { details: err.details } : {}),
          },
        });
        return;
      }

      if (err instanceof ZodError) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: err.issues
              .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
              .join('; '),
            details: err.issues,
          },
        });
        return;
      }

      if (err instanceof Error && err.name === 'ImmutableSnapshotError') {
        res.status(409).json({
          error: { code: 'SNAPSHOT_IMMUTABLE', message: err.message },
        });
        return;
      }

      if (err instanceof Error && err.name === 'CastError') {
        res.status(400).json({
          error: { code: 'INVALID_ID', message: 'Invalid resource identifier.' },
        });
        return;
      }

      const mongoErr = err as { code?: number; keyValue?: Record<string, unknown> };
      if (mongoErr?.code === 11000) {
        res.status(409).json({
          error: {
            code: 'DUPLICATE_KEY',
            message: 'A record with this unique key already exists.',
            details: mongoErr.keyValue,
          },
        });
        return;
      }

      console.error('[api] Unhandled error:', err);
      res.status(500).json({
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An unexpected server error occurred.',
        },
      });
    }
  );

  return app;
}
