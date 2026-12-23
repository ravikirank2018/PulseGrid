import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  CurriculumSnapshotModel,
  FacultyModel,
  HackathonEventModel,
  HigherEdPathModel,
  OutcomeMappingModel,
  PlacementRecordModel,
  ProgramModel,
  QuestionBankItemModel,
  ResearchPaperModel,
  StartupIdeaModel,
  TimetableModel,
} from '../models.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../utils/errors.js';
import {
  findBestSubstitutes,
  generateExamSchedule,
} from '../../shared/timetable.js';
import { computeGraduationPlan } from '../../shared/graph.js';

export const publicRouter = Router();
export const hubRouter = Router();

// Public read-only student roadmap (NO auth required, ZERO PII exposed).
publicRouter.get('/roadmap/:programCode', async (req, res, next) => {
  try {
    const code = String(req.params.programCode).trim().toUpperCase();
    const program = await ProgramModel.findOne({ code }).lean();
    if (!program) {
      throw new AppError(404, 'PROGRAM_NOT_FOUND', 'Program roadmap not found.');
    }

    const [snapshot, faculty, timetables] = await Promise.all([
      CurriculumSnapshotModel.findOne({ programId: program._id })
        .sort({ versionNumber: -1 })
        .lean(),
      FacultyModel.find({ programId: program._id })
        .select('name designation department subjects avatarColor')
        .sort({ name: 1 })
        .lean(),
      TimetableModel.find({ programId: program._id })
        .sort({ semester: 1, generatedAt: -1 })
        .lean(),
    ]);

    const latestBySem = new Map<number, typeof timetables[number]>();
    for (const t of timetables) {
      if (!latestBySem.has(t.semester)) latestBySem.set(t.semester, t);
    }

    res.json({
      program: {
        code: program.code,
        name: program.name,
        department: program.department,
        degreeLevel: program.degreeLevel,
        description: program.description,
        adminEmail: program.adminEmail || '',
        maxCreditsPerSemester: program.maxCreditsPerSemester,
      },
      courses: snapshot?.courses ?? [],
      edges: snapshot?.edges ?? [],
      faculty: faculty.map((f) => ({
        name: f.name,
        designation: f.designation,
        department: f.department,
        subjects: f.subjects,
        avatarColor: f.avatarColor,
      })),
      timetables: [...latestBySem.values()].map((t) => ({
        semester: t.semester,
        title: t.title,
        days: t.days,
        slots: t.slots,
        entries: t.entries,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// All hub routes require authentication.
hubRouter.use(requireAuth);

function requireProgramId(raw: unknown): Types.ObjectId {
  const s = String(raw ?? '').trim();
  if (!Types.ObjectId.isValid(s)) {
    throw new AppError(400, 'INVALID_ID', 'Valid programId is required.');
  }
  return new Types.ObjectId(s);
}

// Generic helper to keep each CRUD endpoint crisp & DRY.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapDoc(d: any) {
  return { ...d, id: String(d._id), programId: String(d.programId) };
}

// --- Placements & Skill Tests ---
const PlacementSchema = z.object({
  programId: z.string(),
  studentName: z.string().trim().min(2).max(120),
  rollNumber: z.string().trim().min(2).max(40),
  batch: z.string().trim().default('2026'),
  codingScore: z.number().min(0).max(100),
  aptitudeScore: z.number().min(0).max(100),
  communicationScore: z.number().min(0).max(100),
  skills: z.array(z.string().trim()).default([]),
  targetRole: z.string().trim().default('Software Engineer'),
  company: z.string().trim().default(''),
  packageLpa: z.number().min(0).default(0),
  status: z.enum(['PREPARING', 'READY', 'INTERVIEWING', 'PLACED']).default('PREPARING'),
});

hubRouter.get('/placements', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await PlacementRecordModel.find({ programId })
      .sort({ overallScore: -1, createdAt: -1 })
      .lean();
    res.json({ placements: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/placements', async (req, res, next) => {
  try {
    const p = PlacementSchema.parse(req.body);
    const overallScore = Math.round(
      p.codingScore * 0.45 + p.aptitudeScore * 0.3 + p.communicationScore * 0.25
    );
    const doc = await PlacementRecordModel.create({
      ...p,
      programId: requireProgramId(p.programId),
      rollNumber: p.rollNumber.toUpperCase(),
      overallScore,
    });
    res.status(201).json({ placement: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/placements/:id', async (req, res, next) => {
  try {
    await PlacementRecordModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Hackathons & Open Source ---
const HackathonSchema = z.object({
  programId: z.string(),
  title: z.string().trim().min(2).max(140),
  organizer: z.string().trim().min(2).max(120),
  type: z.enum(['HACKATHON', 'OPEN_SOURCE']).default('HACKATHON'),
  mode: z.enum(['IN_PERSON', 'ONLINE', 'HYBRID']).default('HYBRID'),
  location: z.string().trim().default('Online'),
  eventDate: z.string().trim().min(2),
  deadline: z.string().trim().default(''),
  theme: z.string().trim().default(''),
  prizePool: z.string().trim().default(''),
  url: z.string().trim().default(''),
  skills: z.array(z.string().trim()).default([]),
  bookmarked: z.boolean().default(false),
});

hubRouter.get('/hackathons', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await HackathonEventModel.find({ programId })
      .sort({ bookmarked: -1, eventDate: 1 })
      .lean();
    res.json({ events: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/hackathons', async (req, res, next) => {
  try {
    const p = HackathonSchema.parse(req.body);
    const doc = await HackathonEventModel.create({
      ...p,
      programId: requireProgramId(p.programId),
    });
    res.status(201).json({ event: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.patch('/hackathons/:id/bookmark', async (req, res, next) => {
  try {
    const existing = await HackathonEventModel.findById(req.params.id);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Event not found.');
    existing.bookmarked = !existing.bookmarked;
    await existing.save();
    res.json({ event: mapDoc(existing.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/hackathons/:id', async (req, res, next) => {
  try {
    await HackathonEventModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Startups & Enterprise Ideas ---
const StartupSchema = z.object({
  programId: z.string(),
  title: z.string().trim().min(2).max(140),
  founder: z.string().trim().min(2).max(120),
  domain: z.string().trim().min(2).max(80),
  stage: z.enum(['IDEA', 'PROTOTYPE', 'INCUBATED', 'FUNDED']).default('IDEA'),
  fundingTarget: z.string().trim().default(''),
  fundingSource: z.string().trim().default(''),
  summary: z.string().trim().default(''),
  nextMilestone: z.string().trim().default(''),
});

hubRouter.get('/startups', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await StartupIdeaModel.find({ programId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ startups: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/startups', async (req, res, next) => {
  try {
    const p = StartupSchema.parse(req.body);
    const doc = await StartupIdeaModel.create({
      ...p,
      programId: requireProgramId(p.programId),
    });
    res.status(201).json({ startup: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/startups/:id', async (req, res, next) => {
  try {
    await StartupIdeaModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Higher Education Pathways ---
const HigherEdSchema = z.object({
  programId: z.string(),
  track: z.enum(['MS_ABROAD', 'MTECH_GATE', 'MBA', 'PHD', 'FELLOWSHIP']).default('MS_ABROAD'),
  title: z.string().trim().min(2).max(140),
  exams: z.array(z.string().trim()).default([]),
  targetScore: z.string().trim().default(''),
  timeline: z.string().trim().default(''),
  scholarships: z.string().trim().default(''),
  topUniversities: z.string().trim().default(''),
  recommendedCourses: z.array(z.string().trim()).default([]),
  notes: z.string().trim().default(''),
});

hubRouter.get('/higher-ed', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await HigherEdPathModel.find({ programId })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ paths: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/higher-ed', async (req, res, next) => {
  try {
    const p = HigherEdSchema.parse(req.body);
    const doc = await HigherEdPathModel.create({
      ...p,
      programId: requireProgramId(p.programId),
    });
    res.status(201).json({ path: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/higher-ed/:id', async (req, res, next) => {
  try {
    await HigherEdPathModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Research Paper Publications ---
const ResearchSchema = z.object({
  programId: z.string(),
  title: z.string().trim().min(3).max(200),
  authors: z.string().trim().min(2).max(200),
  venue: z.string().trim().default(''),
  year: z.number().int().min(2000).max(2040).default(2026),
  status: z
    .enum(['IDEA', 'DRAFTING', 'SUBMITTED', 'UNDER_REVIEW', 'PUBLISHED'])
    .default('DRAFTING'),
  doiOrLink: z.string().trim().default(''),
  abstract: z.string().trim().default(''),
  domain: z.string().trim().default('Computer Science'),
});

hubRouter.get('/research', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await ResearchPaperModel.find({ programId })
      .sort({ year: -1, createdAt: -1 })
      .lean();
    res.json({ papers: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/research', async (req, res, next) => {
  try {
    const p = ResearchSchema.parse(req.body);
    const doc = await ResearchPaperModel.create({
      ...p,
      programId: requireProgramId(p.programId),
    });
    res.status(201).json({ paper: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.patch('/research/:id', async (req, res, next) => {
  try {
    const status = z
      .enum(['IDEA', 'DRAFTING', 'SUBMITTED', 'UNDER_REVIEW', 'PUBLISHED'])
      .parse(req.body.status);
    const updated = await ResearchPaperModel.findByIdAndUpdate(
      req.params.id,
      { $set: { status } },
      { new: true }
    ).lean();
    if (!updated) throw new AppError(404, 'NOT_FOUND', 'Research paper not found.');
    res.json({ paper: mapDoc(updated) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/research/:id', async (req, res, next) => {
  try {
    await ResearchPaperModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Question Bank ---
const QuestionSchema = z.object({
  programId: z.string(),
  courseCode: z.string().trim().min(2).max(20),
  semester: z.number().int().min(1).max(12),
  question: z.string().trim().min(5).max(1000),
  answerKey: z.string().trim().default(''),
  type: z.enum(['MCQ', 'SHORT', 'LONG', 'CODING']).default('SHORT'),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).default('MEDIUM'),
  bloomsLevel: z
    .enum(['REMEMBER', 'UNDERSTAND', 'APPLY', 'ANALYZE', 'EVALUATE', 'CREATE'])
    .default('APPLY'),
  marks: z.number().int().min(1).max(30).default(5),
});

hubRouter.get('/questions', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await QuestionBankItemModel.find({ programId })
      .sort({ semester: 1, courseCode: 1, createdAt: -1 })
      .lean();
    res.json({ questions: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.post('/questions', async (req, res, next) => {
  try {
    const p = QuestionSchema.parse(req.body);
    const doc = await QuestionBankItemModel.create({
      ...p,
      programId: requireProgramId(p.programId),
      courseCode: p.courseCode.toUpperCase(),
    });
    res.status(201).json({ question: mapDoc(doc.toObject()) });
  } catch (err) {
    next(err);
  }
});

hubRouter.delete('/questions/:id', async (req, res, next) => {
  try {
    await QuestionBankItemModel.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Outcome & Skill Mapping (NBA / ABET) ---
hubRouter.get('/outcomes', async (req, res, next) => {
  try {
    const programId = requireProgramId(req.query.programId);
    const docs = await OutcomeMappingModel.find({ programId })
      .sort({ courseCode: 1 })
      .lean();
    res.json({ mappings: docs.map(mapDoc) });
  } catch (err) {
    next(err);
  }
});

hubRouter.put('/outcomes', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        programId: z.string(),
        courseCode: z.string().trim().min(2).max(20),
        outcomes: z.array(z.string().trim()),
        skills: z.array(z.string().trim()).default([]),
      })
      .parse(req.body);
    const programId = requireProgramId(parsed.programId);
    const courseCode = parsed.courseCode.toUpperCase();
    const doc = await OutcomeMappingModel.findOneAndUpdate(
      { programId, courseCode },
      { $set: { outcomes: parsed.outcomes, skills: parsed.skills } },
      { upsert: true, new: true }
    ).lean();
    res.json({ mapping: mapDoc(doc) });
  } catch (err) {
    next(err);
  }
});

// --- Exam Schedule Generator ---
hubRouter.post('/exams/generate', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        programId: z.string(),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        rooms: z.array(z.string().trim()).optional(),
        semesters: z.array(z.number().int()).optional(),
      })
      .parse(req.body);
    const programId = requireProgramId(parsed.programId);
    const [snapshot, faculty] = await Promise.all([
      CurriculumSnapshotModel.findOne({ programId }).sort({ versionNumber: -1 }).lean(),
      FacultyModel.find({ programId }).lean(),
    ]);
    if (!snapshot) throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'No curriculum snapshot found.');
    const result = generateExamSchedule({
      courses: snapshot.courses,
      faculty: faculty.map((f) => ({
        id: f._id.toString(),
        name: f.name,
        subjects: f.subjects,
        maxHoursPerWeek: f.maxHoursPerWeek,
        availability: f.availability,
      })),
      startDate: parsed.startDate,
      rooms: parsed.rooms,
      semesters: parsed.semesters,
    });
    res.json({ schedule: result });
  } catch (err) {
    next(err);
  }
});

// --- Substitute Faculty Finder ---
hubRouter.post('/faculty/substitutes', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        programId: z.string(),
        courseCode: z.string().trim().min(2),
        day: z.enum(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']),
        slotId: z.string().trim().min(1),
        excludeFacultyId: z.string().optional(),
      })
      .parse(req.body);
    const programId = requireProgramId(parsed.programId);
    const [faculty, timetables] = await Promise.all([
      FacultyModel.find({ programId }).lean(),
      TimetableModel.find({ programId }).sort({ generatedAt: -1 }).lean(),
    ]);
    const latestBySem = new Map<number, typeof timetables[number]>();
    for (const t of timetables) {
      if (!latestBySem.has(t.semester)) latestBySem.set(t.semester, t);
    }
    const allEntries = [...latestBySem.values()].flatMap((t) => t.entries ?? []);
    const candidates = findBestSubstitutes({
      courseCode: parsed.courseCode,
      day: parsed.day,
      slotId: parsed.slotId,
      faculty: faculty.map((f) => ({
        id: f._id.toString(),
        name: f.name,
        subjects: f.subjects,
        maxHoursPerWeek: f.maxHoursPerWeek,
        availability: f.availability,
      })),
      entries: allEntries,
      excludeFacultyId: parsed.excludeFacultyId,
    });
    res.json({ candidates });
  } catch (err) {
    next(err);
  }
});

// --- Student Graduation Path Simulator ---
hubRouter.post('/graduation-plan', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        programId: z.string(),
        passedCodes: z.array(z.string().trim()).default([]),
        maxCreditsPerTerm: z.number().int().min(6).max(30).default(18),
      })
      .parse(req.body);
    const programId = requireProgramId(parsed.programId);
    const snapshot = await CurriculumSnapshotModel.findOne({ programId })
      .sort({ versionNumber: -1 })
      .lean();
    if (!snapshot) throw new AppError(404, 'SNAPSHOT_NOT_FOUND', 'No curriculum found.');
    const plan = computeGraduationPlan(
      {
        courses: snapshot.courses,
        edges: snapshot.edges,
        maxCreditsPerSemester: snapshot.maxCreditsPerSemester,
      },
      parsed.passedCodes,
      parsed.maxCreditsPerTerm
    );
    res.json({ plan });
  } catch (err) {
    next(err);
  }
});
