import crypto from 'node:crypto';
import { canonicalizeCurriculum } from '../../shared/graph.js';
import type { CurriculumGraphInput } from '../../shared/types.js';

export function computeSnapshotHash(input: CurriculumGraphInput): string {
  const canonical = canonicalizeCurriculum(input);
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
