import { z } from 'zod';

const SafeImageUrlSchema = z
  .string()
  .trim()
  .max(400_000, 'Image data or URL is too large (max ~250 KB uploaded image)')
  .refine(
    (val) =>
      val === '' ||
      /^https?:\/\/\S+$/i.test(val) ||
      /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val),
    'Image must be a valid http(s) URL or PNG/JPEG/WEBP/GIF image upload'
  );

export const CourseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Course code must contain letters, digits, or hyphens'),
  title: z.string().trim().min(2).max(120),
  credits: z.number().finite().min(0).max(20),
  semester: z.number().int().min(1).max(12),
  category: z.enum(['CORE', 'ELECTIVE', 'FOUNDATION', 'CAPSTONE']),
  department: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  imageUrl: SafeImageUrlSchema.optional(),
});

export const EdgeSchema = z.object({
  prerequisiteCode: z.string().trim().min(2).max(20),
  courseCode: z.string().trim().min(2).max(20),
  type: z.enum(['PREREQUISITE', 'COREQUISITE']).default('PREREQUISITE'),
});

export const ProposalOperationSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('ADD_COURSE'),
    course: CourseSchema,
  }),
  z.object({
    kind: z.literal('UPDATE_COURSE'),
    code: z.string().trim().min(2).max(20),
    patch: CourseSchema.omit({ code: true }).partial(),
  }),
  z.object({
    kind: z.literal('REMOVE_COURSE'),
    code: z.string().trim().min(2).max(20),
  }),
  z.object({
    kind: z.literal('ADD_EDGE'),
    edge: EdgeSchema,
  }),
  z.object({
    kind: z.literal('REMOVE_EDGE'),
    prerequisiteCode: z.string().trim().min(2).max(20),
    courseCode: z.string().trim().min(2).max(20),
  }),
]);

export const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

export const CreateProgramSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9-]+$/, 'Program code must contain letters, digits, or hyphens'),
  name: z.string().trim().min(3).max(140),
  department: z.string().trim().min(2).max(80),
  degreeLevel: z.string().trim().min(2).max(60).default('Undergraduate'),
  description: z.string().trim().max(500).default(''),
  adminEmail: z
    .string()
    .trim()
    .email('Admin email must be a valid email address')
    .or(z.literal(''))
    .optional()
    .default(''),
  maxCreditsPerSemester: z.number().int().min(6).max(36).default(21),
});

export const CreateDraftSnapshotSchema = z.object({
  label: z.string().trim().min(2).max(120),
  parentSnapshotId: z.string().trim().optional(),
  maxCreditsPerSemester: z.number().int().min(6).max(36).optional(),
});

export const UpdateDraftSnapshotSchema = z.object({
  expectedRevision: z.number().int().min(1),
  label: z.string().trim().min(2).max(120).optional(),
  maxCreditsPerSemester: z.number().int().min(6).max(36).optional(),
  courses: z.array(CourseSchema).optional(),
  edges: z.array(EdgeSchema).optional(),
});

export const ApproveSnapshotSchema = z.object({
  expectedRevision: z.number().int().min(1),
  overrideReason: z.string().trim().max(500).optional(),
});

export const RemovalSimulationSchema = z.object({
  courseCodes: z.array(z.string().trim().min(2).max(20)).min(1),
  cascadeDeleteEdges: z.boolean().optional().default(false),
});

export const CreateProposalSchema = z.object({
  baseSnapshotId: z.string().trim().min(1),
  title: z.string().trim().min(3).max(160),
  rationale: z.string().trim().min(5).max(1000),
  operations: z.array(ProposalOperationSchema).min(1),
  submitForReview: z.boolean().optional().default(true),
});

export const ReviewProposalSchema = z.object({
  expectedRevision: z.number().int().min(1),
  comment: z.string().trim().max(1000).optional().default(''),
  overrideReason: z.string().trim().max(500).optional().default(''),
});

export const UpdateUserRoleSchema = z.object({
  role: z.enum(['AUTHOR', 'REVIEWER', 'ADMIN']),
});
