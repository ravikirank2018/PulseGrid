import { Types } from 'mongoose';
import { AuditLogModel } from '../models.js';
import type { AuthenticatedUser } from '../middleware/auth.js';

export interface AuditInput {
  actor: AuthenticatedUser | { id?: string | null; email: string; name: string; role: string };
  action: string;
  entityType: string;
  entityId: string;
  programId?: string | Types.ObjectId | null;
  details?: Record<string, unknown>;
}

export async function recordAudit(input: AuditInput): Promise<void> {
  const actorId =
    input.actor.id && Types.ObjectId.isValid(input.actor.id)
      ? new Types.ObjectId(input.actor.id)
      : null;

  const programId =
    input.programId && Types.ObjectId.isValid(String(input.programId))
      ? new Types.ObjectId(String(input.programId))
      : null;

  await AuditLogModel.create({
    actorId,
    actorEmail: input.actor.email,
    actorName: input.actor.name,
    actorRole: input.actor.role,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    programId,
    details: input.details ?? {},
  });
}
