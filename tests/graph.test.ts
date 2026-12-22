import { describe, expect, it } from 'vitest';
import {
  analyzeCurriculum,
  analyzeRemovalImpact,
  applyOperations,
  canonicalizeCurriculum,
  detectViolations,
  diffCurricula,
  diffViolations,
  findCycles,
  getTransitiveDependents,
  topologicalSort,
} from '../shared/graph.js';
import type { CourseNode, DependencyEdge } from '../shared/types.js';

const course = (
  code: string,
  semester: number,
  credits = 3,
  category: CourseNode['category'] = 'CORE'
): CourseNode => ({
  code,
  title: `Course ${code}`,
  credits,
  semester,
  category,
  department: 'CS',
});

describe('Graph Algorithms & Determinism', () => {
  it('computes deterministic Kahn topological sort and critical path on a diamond DAG', () => {
    const courses = [
      course('A', 1),
      course('B', 2),
      course('C', 2),
      course('D', 3),
      course('E', 4, 6, 'CAPSTONE'),
    ];
    const edges: DependencyEdge[] = [
      { prerequisiteCode: 'A', courseCode: 'B', type: 'PREREQUISITE' },
      { prerequisiteCode: 'A', courseCode: 'C', type: 'PREREQUISITE' },
      { prerequisiteCode: 'B', courseCode: 'D', type: 'PREREQUISITE' },
      { prerequisiteCode: 'C', courseCode: 'D', type: 'PREREQUISITE' },
      { prerequisiteCode: 'D', courseCode: 'E', type: 'PREREQUISITE' },
    ];

    const topo = topologicalSort(courses, edges);
    expect(topo.isDAG).toBe(true);
    expect(topo.order).toEqual(['A', 'B', 'C', 'D', 'E']);

    const report = analyzeCurriculum({ courses, edges });
    expect(report.isDAG).toBe(true);
    expect(report.cycles).toHaveLength(0);
    expect(report.criticalPathLength).toBe(4);
    expect(report.criticalPath).toEqual(['A', 'B', 'D', 'E']);
    expect(report.errorCount).toBe(0);
    expect(report.integrityScore).toBe(100);
  });

  it('detects multi-node cycles via Tarjan SCC without infinite recursion', () => {
    const courses = [
      course('CS101', 1),
      course('CS201', 2),
      course('CS301', 3),
      course('CS401', 4),
    ];
    const edges: DependencyEdge[] = [
      { prerequisiteCode: 'CS101', courseCode: 'CS201', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS201', courseCode: 'CS301', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS301', courseCode: 'CS401', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS401', courseCode: 'CS201', type: 'PREREQUISITE' },
    ];

    const topo = topologicalSort(courses, edges);
    expect(topo.isDAG).toBe(false);
    expect(topo.order).toEqual(['CS101']);
    expect(topo.remainingNodes).toEqual(['CS201', 'CS301', 'CS401']);

    const cycles = findCycles(courses, edges);
    expect(cycles).toHaveLength(1);
    expect(cycles[0].nodes).toEqual(['CS201', 'CS301', 'CS401']);
    expect(cycles[0].signature).toBe('CYCLE:CS201|CS301|CS401');

    // Analysis must still terminate safely and assign layout layers to every node.
    const report = analyzeCurriculum({ courses, edges });
    expect(report.isDAG).toBe(false);
    expect(report.layers).toHaveLength(4);
    expect(report.violations.some((v) => v.type === 'CYCLE')).toBe(true);
  });

  it('detects self-dependency edges explicitly', () => {
    const courses = [course('CS101', 1)];
    const edges: DependencyEdge[] = [
      { prerequisiteCode: 'CS101', courseCode: 'CS101', type: 'PREREQUISITE' },
    ];

    const violations = detectViolations({ courses, edges });
    expect(violations).toHaveLength(1);
    expect(violations[0].type).toBe('SELF_DEPENDENCY');
    expect(violations[0].signature).toBe('SELF_DEPENDENCY:CS101');
  });

  it('identifies ALL genuinely affected direct and transitive downstream dependencies on removal', () => {
    const courses = [
      course('CS101', 1, 4),
      course('CS201', 2, 4),
      course('CS202', 3, 4),
      course('CS203', 3, 3),
      course('CS301', 4, 4),
      course('CS499', 5, 6, 'CAPSTONE'),
      course('ART101', 1, 3, 'ELECTIVE'), // unrelated course
    ];
    const edges: DependencyEdge[] = [
      { prerequisiteCode: 'CS101', courseCode: 'CS201', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS201', courseCode: 'CS202', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS201', courseCode: 'CS203', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS202', courseCode: 'CS301', type: 'PREREQUISITE' },
      { prerequisiteCode: 'CS301', courseCode: 'CS499', type: 'PREREQUISITE' },
    ];

    const impact = analyzeRemovalImpact({ courses, edges }, ['CS201']);
    expect(impact.directDependents).toEqual(['CS202', 'CS203']);
    expect(impact.allAffectedCourses).toEqual(['CS202', 'CS203', 'CS301', 'CS499']);
    expect(impact.allAffectedCourses).not.toContain('ART101');
    expect(impact.allAffectedCourses).not.toContain('CS101');
    expect(impact.affectedCapstones).toEqual(['CS499']);
    expect(impact.affectedCredits).toBe(4 + 3 + 4 + 6);
    expect(impact.violationDelta.introduced.map((v) => v.type)).toEqual([
      'DANGLING_PREREQUISITE',
      'DANGLING_PREREQUISITE',
    ]);

    // Transitive path check
    const deps = getTransitiveDependents(courses, edges, ['CS201']);
    const capstone = deps.find((d) => d.code === 'CS499');
    expect(capstone?.depth).toBe(3);
    expect(capstone?.viaPath).toEqual(['CS201', 'CS202', 'CS301', 'CS499']);
  });

  it('never falsely attributes pre-existing violations to a new change', () => {
    // Baseline already has a credit overload in Semester 1 (24 > 21)
    // and an orphaned capstone CS499 with no prerequisites.
    const baselineCourses = [
      course('A1', 1, 12),
      course('A2', 1, 12),
      course('CS201', 2, 3),
      course('CS499', 5, 6, 'CAPSTONE'),
    ];
    const baselineEdges: DependencyEdge[] = [];

    const baselineViolations = detectViolations({
      courses: baselineCourses,
      edges: baselineEdges,
      maxCreditsPerSemester: 21,
    });
    expect(baselineViolations.map((v) => v.signature).sort()).toEqual([
      'CREDIT_OVERLOAD:SEM-1',
      'ORPHANED_CAPSTONE:CS499',
    ]);

    // New change: add a clean elective CS300 in Semester 3 depending on CS201.
    const proposed = applyOperations(
      { courses: baselineCourses, edges: baselineEdges, maxCreditsPerSemester: 21 },
      [
        { kind: 'ADD_COURSE', course: course('CS300', 3, 3, 'ELECTIVE') },
        {
          kind: 'ADD_EDGE',
          edge: { prerequisiteCode: 'CS201', courseCode: 'CS300', type: 'PREREQUISITE' },
        },
      ]
    );

    const diff = diffCurricula(
      { courses: baselineCourses, edges: baselineEdges, maxCreditsPerSemester: 21 },
      proposed
    );

    // Zero introduced violations! Both baseline issues remain in preExisting.
    expect(diff.violationDelta.introduced).toHaveLength(0);
    expect(diff.violationDelta.preExisting.map((v) => v.signature).sort()).toEqual([
      'CREDIT_OVERLOAD:SEM-1',
      'ORPHANED_CAPSTONE:CS499',
    ]);
    expect(diff.violationDelta.resolved).toHaveLength(0);

    // Also verify introducing a semester-order violation attributes ONLY the new error.
    const badProposed = applyOperations(
      { courses: baselineCourses, edges: baselineEdges, maxCreditsPerSemester: 21 },
      [
        {
          kind: 'ADD_EDGE',
          edge: { prerequisiteCode: 'CS499', courseCode: 'CS201', type: 'PREREQUISITE' },
        },
      ]
    );
    const badViolations = detectViolations(badProposed);
    const delta = diffViolations(baselineViolations, badViolations);
    expect(delta.introduced.map((v) => v.signature)).toEqual([
      'SEMESTER_ORDER:CS499->CS201',
    ]);
    expect(delta.preExisting.map((v) => v.signature).sort()).toEqual([
      'CREDIT_OVERLOAD:SEM-1',
      'ORPHANED_CAPSTONE:CS499',
    ]);
  });

  it('produces identical canonical representation regardless of input ordering', () => {
    const a = canonicalizeCurriculum({
      courses: [course('B', 2), course('A', 1)],
      edges: [
        { prerequisiteCode: 'A', courseCode: 'B', type: 'PREREQUISITE' },
      ],
    });
    const b = canonicalizeCurriculum({
      courses: [course('A', 1), course('B', 2)],
      edges: [
        { prerequisiteCode: 'A', courseCode: 'B', type: 'PREREQUISITE' },
      ],
    });
    expect(a).toBe(b);
  });
});
