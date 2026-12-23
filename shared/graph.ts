import type {
  CourseNode,
  CurriculumDiff,
  CurriculumGraphInput,
  CycleReport,
  DependencyEdge,
  DownstreamImpactItem,
  GraphAnalysisReport,
  GraphViolation,
  LayeredNode,
  ProposalOperation,
  RemovalImpactReport,
  TopoSortResult,
  ViolationDeltaReport,
} from './types.js';

export const DEFAULT_MAX_CREDITS_PER_SEMESTER = 21;

export function normalizeCourseCode(code: string): string {
  return code.trim().toUpperCase();
}

export function normalizeGraph(input: CurriculumGraphInput): {
  courses: CourseNode[];
  edges: DependencyEdge[];
  maxCreditsPerSemester: number;
} {
  const courseMap = new Map<string, CourseNode>();
  for (const c of input.courses) {
    const code = normalizeCourseCode(c.code);
    courseMap.set(code, {
      ...c,
      code,
      title: c.title.trim(),
      department: c.department.trim(),
      description: c.description?.trim() ?? '',
      imageUrl: c.imageUrl?.trim() ?? '',
    });
  }

  const courses = [...courseMap.values()].sort((a, b) =>
    a.code.localeCompare(b.code)
  );

  const edges: DependencyEdge[] = input.edges
    .map((e) => ({
      prerequisiteCode: normalizeCourseCode(e.prerequisiteCode),
      courseCode: normalizeCourseCode(e.courseCode),
      type: e.type,
    }))
    .sort((a, b) => {
      const p = a.prerequisiteCode.localeCompare(b.prerequisiteCode);
      if (p !== 0) return p;
      const c = a.courseCode.localeCompare(b.courseCode);
      if (c !== 0) return c;
      return a.type.localeCompare(b.type);
    });

  return {
    courses,
    edges,
    maxCreditsPerSemester:
      input.maxCreditsPerSemester ?? DEFAULT_MAX_CREDITS_PER_SEMESTER,
  };
}

/**
 * Deterministic canonical JSON representation of a curriculum snapshot.
 * Identical courses/edges/policy always produce the exact same string regardless of insertion order.
 */
export function canonicalizeCurriculum(input: CurriculumGraphInput): string {
  const normalized = normalizeGraph(input);
  const payload = {
    maxCreditsPerSemester: normalized.maxCreditsPerSemester,
    courses: normalized.courses.map((c) => ({
      category: c.category,
      code: c.code,
      credits: c.credits,
      department: c.department,
      description: c.description ?? '',
      imageUrl: c.imageUrl ?? '',
      semester: c.semester,
      title: c.title,
    })),
    edges: normalized.edges.map((e) => ({
      courseCode: e.courseCode,
      prerequisiteCode: e.prerequisiteCode,
      type: e.type,
    })),
  };
  return JSON.stringify(payload);
}

/**
 * Builds deduplicated adjacency lists for valid existing nodes.
 * Edge direction: prerequisiteCode -> courseCode (downstream dependency).
 */
export function buildAdjacency(
  courses: CourseNode[],
  edges: DependencyEdge[]
): {
  nodeSet: Set<string>;
  adj: Map<string, string[]>;
  revAdj: Map<string, string[]>;
} {
  const nodeSet = new Set(courses.map((c) => normalizeCourseCode(c.code)));
  const adjSets = new Map<string, Set<string>>();
  const revAdjSets = new Map<string, Set<string>>();

  for (const code of nodeSet) {
    adjSets.set(code, new Set());
    revAdjSets.set(code, new Set());
  }

  for (const edge of edges) {
    const src = normalizeCourseCode(edge.prerequisiteCode);
    const dst = normalizeCourseCode(edge.courseCode);
    if (!nodeSet.has(src) || !nodeSet.has(dst)) continue;
    adjSets.get(src)!.add(dst);
    revAdjSets.get(dst)!.add(src);
  }

  const adj = new Map<string, string[]>();
  const revAdj = new Map<string, string[]>();
  for (const code of [...nodeSet].sort()) {
    adj.set(code, [...adjSets.get(code)!].sort());
    revAdj.set(code, [...revAdjSets.get(code)!].sort());
  }

  return { nodeSet, adj, revAdj };
}

/**
 * Deterministic Kahn's topological sort (lexicographically smallest tie-breaking).
 * Returns isDAG=false and remainingNodes when any cycle or self-loop exists.
 */
export function topologicalSort(
  courses: CourseNode[],
  edges: DependencyEdge[]
): TopoSortResult {
  const { nodeSet, adj } = buildAdjacency(courses, edges);
  const inDegree = new Map<string, number>();

  for (const code of nodeSet) {
    inDegree.set(code, 0);
  }
  for (const [, targets] of adj.entries()) {
    for (const dst of targets) {
      inDegree.set(dst, (inDegree.get(dst) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [code, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(code);
  }
  queue.sort();

  const order: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    const neighbors = adj.get(current) ?? [];
    for (const next of neighbors) {
      const updated = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, updated);
      if (updated === 0) {
        queue.push(next);
        queue.sort();
      }
    }
  }

  const remainingNodes = [...nodeSet]
    .filter((code) => !order.includes(code))
    .sort();

  return {
    order,
    isDAG: remainingNodes.length === 0,
    remainingNodes,
  };
}

/**
 * Tarjan's Strongly Connected Components (SCC) algorithm.
 * Returns all cyclic SCCs (size > 1) and self-loops with deterministic paths and signatures.
 */
export function findCycles(
  courses: CourseNode[],
  edges: DependencyEdge[]
): CycleReport[] {
  const { nodeSet, adj } = buildAdjacency(courses, edges);
  const nodes = [...nodeSet].sort();

  let index = 0;
  const indices = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, index);
    lowLink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowLink.set(v, Math.min(lowLink.get(v)!, lowLink.get(w)!));
      } else if (onStack.has(w)) {
        lowLink.set(v, Math.min(lowLink.get(v)!, indices.get(w)!));
      }
    }

    if (lowLink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      sccs.push(component.sort());
    }
  }

  for (const v of nodes) {
    if (!indices.has(v)) {
      strongConnect(v);
    }
  }

  const cycles: CycleReport[] = [];

  for (const scc of sccs) {
    if (scc.length > 1) {
      const path = extractCyclePath(scc, adj);
      cycles.push({
        nodes: scc,
        path,
        signature: `CYCLE:${scc.join('|')}`,
      });
    } else if (scc.length === 1) {
      const u = scc[0];
      if ((adj.get(u) ?? []).includes(u)) {
        cycles.push({
          nodes: [u],
          path: [u, u],
          signature: `SELF_DEPENDENCY:${u}`,
        });
      }
    }
  }

  return cycles.sort((a, b) => a.signature.localeCompare(b.signature));
}

function extractCyclePath(
  sccNodes: string[],
  adj: Map<string, string[]>
): string[] {
  const allowed = new Set(sccNodes);
  const start = sccNodes[0];

  // Shortest cycle returning to start via BFS for clean human-readable output.
  const queue: Array<{ node: string; path: string[] }> = [];
  const visited = new Set<string>();

  for (const next of adj.get(start) ?? []) {
    if (!allowed.has(next)) continue;
    if (next === start) return [start, start];
    queue.push({ node: next, path: [start, next] });
    visited.add(next);
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of adj.get(current.node) ?? []) {
      if (!allowed.has(next)) continue;
      if (next === start) {
        return [...current.path, start];
      }
      if (!visited.has(next)) {
        visited.add(next);
        queue.push({ node: next, path: [...current.path, next] });
      }
    }
  }

  return [...sccNodes, start];
}

/**
 * Returns all transitive downstream dependents (BFS shortest depth + path) of a starting set.
 * Cycle-safe: uses visited tracking and never includes the starting nodes themselves.
 */
export function getTransitiveDependents(
  courses: CourseNode[],
  edges: DependencyEdge[],
  startCodes: string[]
): DownstreamImpactItem[] {
  const courseMap = new Map(
    courses.map((c) => [normalizeCourseCode(c.code), c])
  );
  const { adj } = buildAdjacency(courses, edges);

  const starts = new Set(
    startCodes.map(normalizeCourseCode).filter((c) => courseMap.has(c))
  );
  const visited = new Set<string>(starts);
  const queue: Array<{ code: string; depth: number; viaPath: string[] }> = [];

  for (const start of [...starts].sort()) {
    for (const next of adj.get(start) ?? []) {
      if (starts.has(next) || visited.has(next)) continue;
      visited.add(next);
      queue.push({ code: next, depth: 1, viaPath: [start, next] });
    }
  }

  const results: DownstreamImpactItem[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const node = courseMap.get(current.code)!;
    results.push({
      code: node.code,
      title: node.title,
      semester: node.semester,
      credits: node.credits,
      category: node.category,
      depth: current.depth,
      viaPath: current.viaPath,
      isDirect: current.depth === 1,
    });

    for (const next of adj.get(current.code) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push({
        code: next,
        depth: current.depth + 1,
        viaPath: [...current.viaPath, next],
      });
    }
  }

  return results.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    if (a.semester !== b.semester) return a.semester - b.semester;
    return a.code.localeCompare(b.code);
  });
}

/**
 * Returns all transitive upstream prerequisites of a single course.
 */
export function getTransitivePrerequisites(
  courses: CourseNode[],
  edges: DependencyEdge[],
  courseCode: string
): Array<{ code: string; depth: number; viaPath: string[] }> {
  const { nodeSet, revAdj } = buildAdjacency(courses, edges);
  const target = normalizeCourseCode(courseCode);
  if (!nodeSet.has(target)) return [];

  const visited = new Set<string>([target]);
  const queue: Array<{ code: string; depth: number; viaPath: string[] }> = [];

  for (const prev of revAdj.get(target) ?? []) {
    if (visited.has(prev)) continue;
    visited.add(prev);
    queue.push({ code: prev, depth: 1, viaPath: [prev, target] });
  }

  const result: Array<{ code: string; depth: number; viaPath: string[] }> = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    result.push(cur);
    for (const prev of revAdj.get(cur.code) ?? []) {
      if (visited.has(prev)) continue;
      visited.add(prev);
      queue.push({
        code: prev,
        depth: cur.depth + 1,
        viaPath: [prev, ...cur.viaPath],
      });
    }
  }

  return result.sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.code.localeCompare(b.code);
  });
}

/**
 * Detects all structural and policy violations with deterministic canonical signatures.
 */
export function detectViolations(
  input: CurriculumGraphInput
): GraphViolation[] {
  const { courses, edges, maxCreditsPerSemester } = normalizeGraph(input);
  const courseMap = new Map(courses.map((c) => [c.code, c]));
  const violations: GraphViolation[] = [];

  // 1. Duplicate edges
  const seenEdges = new Set<string>();
  for (const edge of edges) {
    const key = `${edge.prerequisiteCode}->${edge.courseCode}`;
    if (seenEdges.has(key)) {
      const sig = `DUPLICATE_EDGE:${edge.prerequisiteCode}->${edge.courseCode}`;
      if (!violations.some((v) => v.signature === sig)) {
        violations.push({
          signature: sig,
          type: 'DUPLICATE_EDGE',
          severity: 'WARNING',
          message: `Duplicate dependency edge detected between ${edge.prerequisiteCode} and ${edge.courseCode}.`,
          affectedCourses: [edge.prerequisiteCode, edge.courseCode],
        });
      }
    }
    seenEdges.add(key);
  }

  // 2. Self-dependencies & dangling prerequisites & semester ordering
  const selfLoops = new Set<string>();
  for (const edge of edges) {
    if (edge.prerequisiteCode === edge.courseCode) {
      if (!selfLoops.has(edge.courseCode)) {
        selfLoops.add(edge.courseCode);
        violations.push({
          signature: `SELF_DEPENDENCY:${edge.courseCode}`,
          type: 'SELF_DEPENDENCY',
          severity: 'ERROR',
          message: `${edge.courseCode} lists itself as a prerequisite.`,
          affectedCourses: [edge.courseCode],
        });
      }
      continue;
    }

    const prereqCourse = courseMap.get(edge.prerequisiteCode);
    const targetCourse = courseMap.get(edge.courseCode);

    if (!prereqCourse || !targetCourse) {
      const missing = !prereqCourse ? edge.prerequisiteCode : edge.courseCode;
      const present = prereqCourse ? edge.prerequisiteCode : edge.courseCode;
      const sig = `DANGLING_PREREQUISITE:${edge.prerequisiteCode}->${edge.courseCode}`;
      if (!violations.some((v) => v.signature === sig)) {
        violations.push({
          signature: sig,
          type: 'DANGLING_PREREQUISITE',
          severity: 'ERROR',
          message: `Dependency ${edge.prerequisiteCode} -> ${edge.courseCode} references missing course ${missing}.`,
          affectedCourses: [missing, present].sort(),
          metadata: {
            prerequisiteCode: edge.prerequisiteCode,
            courseCode: edge.courseCode,
            missingCourse: missing,
          },
        });
      }
      continue;
    }

    if (
      edge.type === 'PREREQUISITE' &&
      prereqCourse.semester >= targetCourse.semester
    ) {
      const sig = `SEMESTER_ORDER:${edge.prerequisiteCode}->${edge.courseCode}`;
      if (!violations.some((v) => v.signature === sig)) {
        violations.push({
          signature: sig,
          type: 'SEMESTER_ORDER_VIOLATION',
          severity: 'ERROR',
          message: `Prerequisite ${prereqCourse.code} (Sem ${prereqCourse.semester}) cannot be scheduled in the same or later semester than ${targetCourse.code} (Sem ${targetCourse.semester}).`,
          affectedCourses: [prereqCourse.code, targetCourse.code],
          semester: targetCourse.semester,
          metadata: {
            prerequisiteSemester: prereqCourse.semester,
            courseSemester: targetCourse.semester,
            edgeType: edge.type,
          },
        });
      }
    } else if (
      edge.type === 'COREQUISITE' &&
      prereqCourse.semester > targetCourse.semester
    ) {
      const sig = `SEMESTER_ORDER_COREQ:${edge.prerequisiteCode}->${edge.courseCode}`;
      if (!violations.some((v) => v.signature === sig)) {
        violations.push({
          signature: sig,
          type: 'SEMESTER_ORDER_VIOLATION',
          severity: 'ERROR',
          message: `Corequisite ${prereqCourse.code} (Sem ${prereqCourse.semester}) is scheduled later than ${targetCourse.code} (Sem ${targetCourse.semester}).`,
          affectedCourses: [prereqCourse.code, targetCourse.code],
          semester: targetCourse.semester,
          metadata: {
            prerequisiteSemester: prereqCourse.semester,
            courseSemester: targetCourse.semester,
            edgeType: edge.type,
          },
        });
      }
    }
  }

  // 3. Multi-node cycles (Tarjan SCC; self-loops already reported above)
  const cycles = findCycles(courses, edges);
  for (const cycle of cycles) {
    if (cycle.nodes.length <= 1) continue;
    violations.push({
      signature: cycle.signature,
      type: 'CYCLE',
      severity: 'ERROR',
      message: `Circular prerequisite dependency detected: ${cycle.path.join(' -> ')}.`,
      affectedCourses: cycle.nodes,
      metadata: { path: cycle.path },
    });
  }

  // 4. Semester credit overload
  const semesterCredits = new Map<number, string[]>();
  const semesterTotals = new Map<number, number>();
  for (const c of courses) {
    semesterTotals.set(
      c.semester,
      (semesterTotals.get(c.semester) ?? 0) + c.credits
    );
    const list = semesterCredits.get(c.semester) ?? [];
    list.push(c.code);
    semesterCredits.set(c.semester, list);
  }
  for (const [sem, total] of [...semesterTotals.entries()].sort(
    (a, b) => a[0] - b[0]
  )) {
    if (total > maxCreditsPerSemester) {
      violations.push({
        signature: `CREDIT_OVERLOAD:SEM-${sem}`,
        type: 'CREDIT_OVERLOAD',
        severity: 'WARNING',
        message: `Semester ${sem} totals ${total} credits, exceeding the limit of ${maxCreditsPerSemester}.`,
        affectedCourses: (semesterCredits.get(sem) ?? []).sort(),
        semester: sem,
        metadata: { totalCredits: total, maxCreditsPerSemester },
      });
    }
  }

  // 5. Orphaned capstone (capstone course with zero prerequisites in a curriculum with > 1 course)
  if (courses.length > 1) {
    const { revAdj } = buildAdjacency(courses, edges);
    for (const c of courses) {
      if (c.category === 'CAPSTONE' && (revAdj.get(c.code) ?? []).length === 0) {
        violations.push({
          signature: `ORPHANED_CAPSTONE:${c.code}`,
          type: 'ORPHANED_CAPSTONE',
          severity: 'WARNING',
          message: `Capstone course ${c.code} has no prerequisite foundation courses linked.`,
          affectedCourses: [c.code],
          semester: c.semester,
        });
      }
    }
  }

  return violations.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'ERROR' ? -1 : 1;
    }
    return a.signature.localeCompare(b.signature);
  });
}

/**
 * Separates violations into:
 * - introduced: ONLY in proposed (truly caused by the new change)
 * - preExisting: in BOTH baseline and proposed (MUST NOT be attributed to the new change)
 * - resolved: in baseline but no longer in proposed
 */
export function diffViolations(
  baselineViolations: GraphViolation[],
  proposedViolations: GraphViolation[]
): ViolationDeltaReport {
  const baselineSigs = new Set(baselineViolations.map((v) => v.signature));
  const proposedSigs = new Set(proposedViolations.map((v) => v.signature));

  const introduced = proposedViolations.filter(
    (v) => !baselineSigs.has(v.signature)
  );
  const preExisting = proposedViolations.filter((v) =>
    baselineSigs.has(v.signature)
  );
  const resolved = baselineViolations.filter(
    (v) => !proposedSigs.has(v.signature)
  );

  return { introduced, preExisting, resolved };
}

/**
 * Computes critical path (longest chain of prerequisites) and layer assignments.
 * Cycle-safe: falls back to semester-based layering for cyclic SCC nodes so graph rendering never loops.
 */
export function computeLayersAndCriticalPath(
  courses: CourseNode[],
  edges: DependencyEdge[],
  topo: TopoSortResult,
  cycles: CycleReport[]
): {
  layers: LayeredNode[];
  criticalPath: string[];
  criticalPathLength: number;
  maxDepth: number;
} {
  const { nodeSet, adj, revAdj } = buildAdjacency(courses, edges);
  const courseMap = new Map(
    courses.map((c) => [normalizeCourseCode(c.code), c])
  );
  const cycleMembers = new Set<string>();
  for (const c of cycles) {
    for (const n of c.nodes) cycleMembers.add(n);
  }

  const layerMap = new Map<string, number>();
  const predecessor = new Map<string, string | null>();

  if (topo.isDAG) {
    for (const code of topo.order) {
      const parents = revAdj.get(code) ?? [];
      if (parents.length === 0) {
        layerMap.set(code, 0);
        predecessor.set(code, null);
      } else {
        let bestParent = parents[0];
        let bestDepth = layerMap.get(bestParent) ?? 0;
        for (const p of parents.slice(1)) {
          const d = layerMap.get(p) ?? 0;
          if (d > bestDepth || (d === bestDepth && p < bestParent)) {
            bestDepth = d;
            bestParent = p;
          }
        }
        layerMap.set(code, bestDepth + 1);
        predecessor.set(code, bestParent);
      }
    }
  } else {
    // Topological order covers acyclic prefix; place cycle nodes by their semester - 1.
    for (const code of topo.order) {
      const parents = (revAdj.get(code) ?? []).filter((p) => layerMap.has(p));
      if (parents.length === 0) {
        layerMap.set(code, 0);
      } else {
        layerMap.set(
          code,
          Math.max(...parents.map((p) => layerMap.get(p) ?? 0)) + 1
        );
      }
    }
    for (const code of nodeSet) {
      if (!layerMap.has(code)) {
        const sem = courseMap.get(code)?.semester ?? 1;
        layerMap.set(code, Math.max(0, sem - 1));
      }
    }
  }

  // Extract critical path (when DAG)
  let criticalPath: string[] = [];
  if (topo.isDAG && topo.order.length > 0) {
    let endNode = topo.order[0];
    let bestDepth = layerMap.get(endNode) ?? 0;
    for (const code of topo.order) {
      const d = layerMap.get(code) ?? 0;
      if (d > bestDepth || (d === bestDepth && code < endNode)) {
        bestDepth = d;
        endNode = code;
      }
    }
    const chain: string[] = [];
    let cur: string | null = endNode;
    while (cur !== null) {
      chain.unshift(cur);
      cur = predecessor.get(cur) ?? null;
    }
    criticalPath = chain;
  }

  // Group into layers sorted deterministically by semester then code.
  const buckets = new Map<number, string[]>();
  for (const [code, layer] of layerMap.entries()) {
    const arr = buckets.get(layer) ?? [];
    arr.push(code);
    buckets.set(layer, arr);
  }

  const layers: LayeredNode[] = [];
  let maxDepth = 0;
  for (const layer of [...buckets.keys()].sort((a, b) => a - b)) {
    if (layer > maxDepth) maxDepth = layer;
    const sortedCodes = buckets.get(layer)!.sort((a, b) => {
      const semA = courseMap.get(a)?.semester ?? 0;
      const semB = courseMap.get(b)?.semester ?? 0;
      if (semA !== semB) return semA - semB;
      return a.localeCompare(b);
    });
    sortedCodes.forEach((code, idx) => {
      layers.push({
        code,
        layer,
        orderInLayer: idx,
        inDegree: (revAdj.get(code) ?? []).length,
        outDegree: (adj.get(code) ?? []).length,
        isCycleMember: cycleMembers.has(code),
      });
    });
  }

  return {
    layers,
    criticalPath,
    criticalPathLength: criticalPath.length,
    maxDepth,
  };
}

/**
 * Full deterministic analysis report for a curriculum graph.
 * Integrity score is 100 - (errorCount * 15) - (warningCount * 5), clamped to [0, 100].
 */
export function analyzeCurriculum(
  input: CurriculumGraphInput
): GraphAnalysisReport {
  const { courses, edges, maxCreditsPerSemester } = normalizeGraph(input);
  const { adj, revAdj } = buildAdjacency(courses, edges);
  const topo = topologicalSort(courses, edges);
  const cycles = findCycles(courses, edges);
  const violations = detectViolations({ courses, edges, maxCreditsPerSemester });
  const { layers, criticalPath, criticalPathLength, maxDepth } =
    computeLayersAndCriticalPath(courses, edges, topo, cycles);

  const semesterCredits: Record<number, number> = {};
  let totalCredits = 0;
  for (const c of courses) {
    totalCredits += c.credits;
    semesterCredits[c.semester] = (semesterCredits[c.semester] ?? 0) + c.credits;
  }

  const errorCount = violations.filter((v) => v.severity === 'ERROR').length;
  const warningCount = violations.filter((v) => v.severity === 'WARNING').length;
  const integrityScore =
    courses.length === 0
      ? 100
      : Math.max(0, Math.min(100, 100 - errorCount * 15 - warningCount * 5));

  const isolatedCourses: string[] = [];
  const roots: string[] = [];
  const sinks: string[] = [];
  for (const c of courses) {
    const inDeg = (revAdj.get(c.code) ?? []).length;
    const outDeg = (adj.get(c.code) ?? []).length;
    if (inDeg === 0 && outDeg === 0) isolatedCourses.push(c.code);
    if (inDeg === 0) roots.push(c.code);
    if (outDeg === 0) sinks.push(c.code);
  }

  return {
    nodeCount: courses.length,
    edgeCount: edges.length,
    totalCredits,
    semesterCredits,
    isDAG: topo.isDAG,
    topologicalOrder: topo.order,
    cycles,
    criticalPath,
    criticalPathLength,
    maxDepth,
    violations,
    errorCount,
    warningCount,
    integrityScore,
    layers,
    isolatedCourses,
    roots,
    sinks,
  };
}

/**
 * Simulates removing one or more courses and reports ALL genuinely affected
 * downstream courses, broken links, capstone impact, and strictly attributed violation deltas.
 */
export function analyzeRemovalImpact(
  input: CurriculumGraphInput,
  courseCodesToRemove: string[],
  options: { cascadeDeleteEdges?: boolean } = {}
): RemovalImpactReport {
  const { courses, edges, maxCreditsPerSemester } = normalizeGraph(input);
  const removeSet = new Set(
    courseCodesToRemove
      .map(normalizeCourseCode)
      .filter((code) => courses.some((c) => c.code === code))
  );
  const removedCourses = [...removeSet].sort();

  const transitiveDependents = getTransitiveDependents(
    courses,
    edges,
    removedCourses
  );
  const directDependents = transitiveDependents
    .filter((d) => d.isDirect)
    .map((d) => d.code)
    .sort();
  const allAffectedCourses = transitiveDependents.map((d) => d.code).sort();
  const affectedCapstones = transitiveDependents
    .filter((d) => d.category === 'CAPSTONE')
    .map((d) => d.code)
    .sort();
  const affectedCredits = transitiveDependents.reduce(
    (sum, d) => sum + d.credits,
    0
  );
  const removedCredits = courses
    .filter((c) => removeSet.has(c.code))
    .reduce((sum, c) => sum + c.credits, 0);

  const affectedSemesters = [
    ...new Set(transitiveDependents.map((d) => d.semester)),
  ].sort((a, b) => a - b);

  const removedEdges = edges.filter(
    (e) =>
      removeSet.has(e.prerequisiteCode) || removeSet.has(e.courseCode)
  );

  // When cascadeDeleteEdges is false (default for impact auditing), edges whose
  // prerequisite was removed remain as dangling references on surviving courses
  // so that broken downstream dependencies are surfaced honestly as introduced errors.
  const remainingCourses = courses.filter((c) => !removeSet.has(c.code));
  const remainingEdges = options.cascadeDeleteEdges
    ? edges.filter(
        (e) =>
          !removeSet.has(e.prerequisiteCode) && !removeSet.has(e.courseCode)
      )
    : edges.filter((e) => !removeSet.has(e.courseCode));

  const baselineViolations = detectViolations({
    courses,
    edges,
    maxCreditsPerSemester,
  });
  const postViolations = detectViolations({
    courses: remainingCourses,
    edges: remainingEdges,
    maxCreditsPerSemester,
  });

  const violationDelta = diffViolations(baselineViolations, postViolations);

  return {
    removedCourses,
    removedEdges,
    directDependents,
    transitiveDependents,
    allAffectedCourses,
    affectedCapstones,
    affectedCredits,
    removedCredits,
    baselineViolationCount: baselineViolations.length,
    postRemovalViolationCount: postViolations.length,
    violationDelta,
    affectedSemesters,
  };
}

/**
 * Applies a sequence of proposal operations to a baseline curriculum graph.
 * Does NOT mutate input objects.
 */
export function applyOperations(
  baseline: CurriculumGraphInput,
  operations: ProposalOperation[]
): { courses: CourseNode[]; edges: DependencyEdge[]; maxCreditsPerSemester: number } {
  const normalized = normalizeGraph(baseline);
  const courseMap = new Map(
    normalized.courses.map((c) => [c.code, { ...c }])
  );
  let edges = normalized.edges.map((e) => ({ ...e }));

  for (const op of operations) {
    switch (op.kind) {
      case 'ADD_COURSE': {
        const code = normalizeCourseCode(op.course.code);
        courseMap.set(code, {
          ...op.course,
          code,
          title: op.course.title.trim(),
          department: op.course.department.trim(),
          description: op.course.description?.trim() ?? '',
          imageUrl: op.course.imageUrl?.trim() ?? '',
        });
        break;
      }
      case 'UPDATE_COURSE': {
        const code = normalizeCourseCode(op.code);
        const existing = courseMap.get(code);
        if (existing) {
          courseMap.set(code, {
            ...existing,
            ...op.patch,
            code,
          });
        }
        break;
      }
      case 'REMOVE_COURSE': {
        const code = normalizeCourseCode(op.code);
        courseMap.delete(code);
        // Keep incoming edges that belong to surviving courses as dangling edges
        // ONLY if another course still depends on the removed course, so dangling
        // errors are explicitly visible; drop edges originating INTO the removed course.
        edges = edges.filter((e) => e.courseCode !== code);
        break;
      }
      case 'ADD_EDGE': {
        const prereq = normalizeCourseCode(op.edge.prerequisiteCode);
        const course = normalizeCourseCode(op.edge.courseCode);
        const exists = edges.some(
          (e) =>
            e.prerequisiteCode === prereq &&
            e.courseCode === course &&
            e.type === op.edge.type
        );
        if (!exists) {
          edges.push({
            prerequisiteCode: prereq,
            courseCode: course,
            type: op.edge.type,
          });
        }
        break;
      }
      case 'REMOVE_EDGE': {
        const prereq = normalizeCourseCode(op.prerequisiteCode);
        const course = normalizeCourseCode(op.courseCode);
        edges = edges.filter(
          (e) => !(e.prerequisiteCode === prereq && e.courseCode === course)
        );
        break;
      }
    }
  }

  return normalizeGraph({
    courses: [...courseMap.values()],
    edges,
    maxCreditsPerSemester: normalized.maxCreditsPerSemester,
  });
}

/**
 * Computes structural + violation delta diff between two snapshots.
 */
export function diffCurricula(
  baseline: CurriculumGraphInput,
  proposed: CurriculumGraphInput
): CurriculumDiff {
  const baseNorm = normalizeGraph(baseline);
  const propNorm = normalizeGraph(proposed);

  const baseCourses = new Map(baseNorm.courses.map((c) => [c.code, c]));
  const propCourses = new Map(propNorm.courses.map((c) => [c.code, c]));

  const addedCourses: CourseNode[] = [];
  const removedCourses: CourseNode[] = [];
  const modifiedCourses: CurriculumDiff['modifiedCourses'] = [];

  for (const [code, prop] of propCourses.entries()) {
    const base = baseCourses.get(code);
    if (!base) {
      addedCourses.push(prop);
    } else {
      const changedFields: string[] = [];
      if (base.title !== prop.title) changedFields.push('title');
      if (base.credits !== prop.credits) changedFields.push('credits');
      if (base.semester !== prop.semester) changedFields.push('semester');
      if (base.category !== prop.category) changedFields.push('category');
      if (base.department !== prop.department) changedFields.push('department');
      if ((base.description ?? '') !== (prop.description ?? '')) {
        changedFields.push('description');
      }
      if ((base.imageUrl ?? '') !== (prop.imageUrl ?? '')) {
        changedFields.push('imageUrl');
      }
      if (changedFields.length > 0) {
        modifiedCourses.push({ code, before: base, after: prop, changedFields });
      }
    }
  }

  for (const [code, base] of baseCourses.entries()) {
    if (!propCourses.has(code)) {
      removedCourses.push(base);
    }
  }

  const edgeKey = (e: DependencyEdge) =>
    `${e.prerequisiteCode}->${e.courseCode}:${e.type}`;
  const baseEdgeMap = new Map(baseNorm.edges.map((e) => [edgeKey(e), e]));
  const propEdgeMap = new Map(propNorm.edges.map((e) => [edgeKey(e), e]));

  const addedEdges = propNorm.edges.filter((e) => !baseEdgeMap.has(edgeKey(e)));
  const removedEdges = baseNorm.edges.filter((e) => !propEdgeMap.has(edgeKey(e)));

  const baseViolations = detectViolations(baseNorm);
  const propViolations = detectViolations(propNorm);

  return {
    addedCourses,
    removedCourses,
    modifiedCourses,
    addedEdges,
    removedEdges,
    violationDelta: diffViolations(baseViolations, propViolations),
  };
}

export interface GraduationPlanResult {
  completedCourses: string[];
  remainingSemesters: Array<{
    termIndex: number;
    courses: CourseNode[];
    totalCredits: number;
  }>;
  unschedulable: string[];
  totalRemainingCredits: number;
  estimatedTermsToGraduate: number;
}

/**
 * Computes the shortest remaining term-by-term graduation plan given already
 * passed course codes, respecting prerequisites and max credits per term.
 */
export function computeGraduationPlan(
  input: CurriculumGraphInput,
  passedCodes: string[],
  maxCreditsPerTerm = 18
): GraduationPlanResult {
  const { courses, edges } = normalizeGraph(input);
  const courseMap = new Map(courses.map((c) => [c.code, c]));
  const completed = new Set(
    passedCodes.map(normalizeCourseCode).filter((c) => courseMap.has(c))
  );
  const { revAdj } = buildAdjacency(courses, edges);

  const remaining = new Set(
    courses.filter((c) => !completed.has(c.code)).map((c) => c.code)
  );
  const terms: GraduationPlanResult['remainingSemesters'] = [];

  for (let termIdx = 1; termIdx <= 12 && remaining.size > 0; termIdx += 1) {
    const ready = [...remaining]
      .filter((code) => {
        const prereqs = revAdj.get(code) ?? [];
        return prereqs.every((p) => completed.has(p));
      })
      .map((code) => courseMap.get(code)!)
      .sort((a, b) => a.semester - b.semester || b.credits - a.credits || a.code.localeCompare(b.code));

    if (ready.length === 0) break;

    const picked: CourseNode[] = [];
    let credits = 0;
    for (const c of ready) {
      if (credits + c.credits <= maxCreditsPerTerm || picked.length === 0) {
        picked.push(c);
        credits += c.credits;
      }
    }

    for (const c of picked) {
      remaining.delete(c.code);
      completed.add(c.code);
    }

    terms.push({
      termIndex: termIdx,
      courses: picked,
      totalCredits: credits,
    });
  }

  const unschedulable = [...remaining].sort();
  const totalRemainingCredits = courses
    .filter((c) => !passedCodes.map(normalizeCourseCode).includes(c.code))
    .reduce((sum, c) => sum + c.credits, 0);

  return {
    completedCourses: passedCodes.map(normalizeCourseCode).filter((c) => courseMap.has(c)).sort(),
    remainingSemesters: terms,
    unschedulable,
    totalRemainingCredits,
    estimatedTermsToGraduate: terms.length,
  };
}
