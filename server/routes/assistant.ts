import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  CurriculumSnapshotModel,
  FacultyModel,
  HackathonEventModel,
  HigherEdPathModel,
  PlacementRecordModel,
  ProgramModel,
  QuestionBankItemModel,
  ResearchPaperModel,
  StartupIdeaModel,
  TimetableModel,
} from '../models.js';
import { requireAuth } from '../middleware/auth.js';
import { analyzeCurriculum } from '../../shared/graph.js';

export const assistantRouter = Router();
assistantRouter.use(requireAuth);

const ChatSchema = z.object({
  programId: z.string().optional(),
  message: z.string().trim().min(1).max(1500),
});

assistantRouter.post('/chat', async (req, res, next) => {
  try {
    const parsed = ChatSchema.parse(req.body);
    const q = parsed.message.toLowerCase();

    let programName = 'your curriculum';
    let coursesCount = 0;
    let totalCredits = 0;
    let facultyNames: string[] = [];
    let timetableCount = 0;
    let placedCount = 0;
    let avgScore = 0;
    let hackathons: string[] = [];
    let startups: string[] = [];
    let papersCount = 0;
    let questionsCount = 0;
    let higherEdTracks: string[] = [];
    let violationsCount = 0;
    let sampleCourses: string[] = [];
    let courseList: Array<{ code: string; title: string; semester: number; credits: number }> = [];

    if (parsed.programId && Types.ObjectId.isValid(parsed.programId)) {
      const pid = new Types.ObjectId(parsed.programId);
      const [
        program,
        snap,
        faculty,
        timetables,
        placements,
        events,
        startupDocs,
        paths,
        papers,
        questions,
      ] = await Promise.all([
        ProgramModel.findById(pid).lean(),
        CurriculumSnapshotModel.findOne({ programId: pid }).sort({ versionNumber: -1 }).lean(),
        FacultyModel.find({ programId: pid }).lean(),
        TimetableModel.find({ programId: pid }).lean(),
        PlacementRecordModel.find({ programId: pid }).lean(),
        HackathonEventModel.find({ programId: pid }).lean(),
        StartupIdeaModel.find({ programId: pid }).lean(),
        HigherEdPathModel.find({ programId: pid }).lean(),
        ResearchPaperModel.find({ programId: pid }).lean(),
        QuestionBankItemModel.find({ programId: pid }).lean(),
      ]);

      programName = program?.name ?? programName;
      courseList = (snap?.courses ?? []).map((c) => ({
        code: c.code,
        title: c.title,
        semester: c.semester,
        credits: c.credits,
      }));
      coursesCount = courseList.length;
      sampleCourses = courseList.slice(0, 8).map((c) => `${c.code} (${c.title})`);
      if (snap) {
        const analysis = analyzeCurriculum({
          courses: snap.courses,
          edges: snap.edges,
          maxCreditsPerSemester: snap.maxCreditsPerSemester,
        });
        totalCredits = analysis.totalCredits;
        violationsCount = analysis.violations.length;
      }
      facultyNames = faculty.map((f) => `${f.name} (${f.subjects.join(', ')})`);
      timetableCount = timetables.length;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      placedCount = placements.filter((p: any) => p.status === 'PLACED').length;
      if (placements.length > 0) {
        avgScore = Math.round(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          placements.reduce((s: number, p: any) => s + (p.overallScore ?? 0), 0) / placements.length
        );
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      hackathons = events.map((e: any) => `${e.title} (${e.location}, ${e.eventDate})`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      startups = startupDocs.map((s: any) => `${s.title} [${s.stage}]`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      higherEdTracks = paths.map((p: any) => `${p.title} (${(p.exams ?? []).join('/')})`);
      papersCount = papers.length;
      questionsCount = questions.length;
    }

    // If GEMINI_API_KEY is configured, call Google Gemini with live MongoDB Atlas context!
    const geminiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (geminiKey) {
      try {
        const context = `Program: ${programName}. Courses (${coursesCount}, ${totalCredits} cr): ${sampleCourses.join('; ')}. Violations: ${violationsCount}. Faculty (${facultyNames.length}): ${facultyNames.slice(0, 8).join('; ')}. Timetables: ${timetableCount}. Placements placed: ${placedCount}, avg skill score: ${avgScore}%. Hackathons/OSS: ${hackathons.slice(0, 5).join('; ')}. Startups: ${startups.slice(0, 5).join('; ')}. Higher Ed: ${higherEdTracks.slice(0, 5).join('; ')}. Research papers: ${papersCount}. Question bank items: ${questionsCount}.`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `You are the CURRICULUM OS Academic Assistant. Answer concisely and helpfully using ONLY this live database context when citing numbers.\n\nContext: ${context}\n\nUser Question: ${parsed.message}`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (resp.ok) {
          const data = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (reply) {
            res.json({ reply, mode: 'gemini' });
            return;
          }
        }
      } catch {
        // Fall through cleanly to grounded local assistant.
      }
    }

    // Grounded deterministic curriculum assistant powered by live Atlas records.
    let reply = '';
    if (/placement|score|company|job|package|skill test/.test(q)) {
      reply = `In **${programName}**, ${placedCount} student(s) are currently marked **PLACED**, with an average placement skill test score of **${avgScore}%**. Open the **Careers** tab to inspect coding, aptitude, and communication breakdowns or add new students.`;
    } else if (/hackathon|open source|gsoc|contest|event/.test(q)) {
      reply =
        hackathons.length > 0
          ? `Here are tracked hackathons & open-source opportunities for **${programName}**:\n• ${hackathons.slice(0, 5).join('\n• ')}\n\nOpen **Careers → Hackathons & Open Source** to bookmark or add more.`
          : `No hackathons or open-source programs are tracked yet. Head to **Careers → Hackathons & Open Source** to add upcoming nearby events.`;
    } else if (/startup|fund|enterprise|incubator|idea|grant/.test(q)) {
      reply =
        startups.length > 0
          ? `Active student startup ideas in **${programName}**:\n• ${startups.slice(0, 5).join('\n• ')}\n\nVisit **Careers → Startups & Funding** to track milestones, incubation status, and funding targets.`
          : `No startup ideas added yet. Visit **Careers → Startups & Funding** to pitch ideas and plan funding stages.`;
    } else if (/higher|gate|gre|mtech|ms |mba|phd|abroad|study/.test(q)) {
      reply =
        higherEdTracks.length > 0
          ? `Higher education tracks configured for **${programName}**:\n• ${higherEdTracks.slice(0, 5).join('\n• ')}\n\nOpen **Careers → Higher Education** for target exam scores, scholarships, and timelines.`
          : `Explore **Careers → Higher Education** to add MS, M.Tech (GATE), MBA, or PhD pathways.`;
    } else if (/research|paper|publish|ieee|journal|doi/.test(q)) {
      reply = `**${programName}** currently tracks **${papersCount} research paper(s)** across Idea → Drafting → Submitted → Published stages. Open the **Research** tab to update statuses or add new publications.`;
    } else if (/question|bank|exam paper|mcq|bloom|quiz/.test(q)) {
      reply = `Your Question Bank holds **${questionsCount} question(s)** tagged by difficulty, Bloom's taxonomy level, and marks. Open **Research → Question Bank** to filter and print a formatted exam paper!`;
    } else if (/faculty|teacher|professor|substitute|load/.test(q)) {
      reply =
        facultyNames.length > 0
          ? `**${facultyNames.length} faculty member(s)** are assigned in **${programName}**:\n• ${facultyNames.slice(0, 6).join('\n• ')}\n\nOpen **Faculty** to check load balance or use the **Substitute Finder** when someone is on leave.`
          : `No faculty members added yet. Open **Faculty** to add professors and assign subjects.`;
    } else if (/timetable|schedule|clash|swap|exam/.test(q)) {
      reply = `**${programName}** has **${timetableCount} saved weekly timetable(s)**. Open **Timetable** to drag-and-swap classes with live clash protection, run the **Exam Schedule Generator**, export CSV, or print.`;
    } else if (/course|subject|credit|sem|prereq/.test(q)) {
      reply = `**${programName}** has **${coursesCount} subjects** totaling **${totalCredits} credits** (${violationsCount} diagnostic issue(s)). Sample courses: ${sampleCourses.slice(0, 6).join(', ')}. Use **Re-Sequencer** to test moving courses across semesters!`;
    } else {
      reply = `I'm your **CURRICULUM OS Assistant** connected live to **${programName}**:\n• **${coursesCount} subjects** (${totalCredits} credits, ${violationsCount} issues)\n• **${facultyNames.length} faculty** · **${timetableCount} timetables**\n• **${placedCount} placed** (avg skill score **${avgScore}%**) · **${hackathons.length} hackathons/OSS**\n• **${startups.length} startup ideas** · **${papersCount} research papers** · **${questionsCount} questions**\n\nAsk me about *placements, hackathons, startups, higher ed, faculty substitutes, timetables, exams, research,* or *question bank*!`;
    }

    res.json({ reply, mode: 'local-engine' });
  } catch (err) {
    next(err);
  }
});
