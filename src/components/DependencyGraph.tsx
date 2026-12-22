import { useMemo, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  GitBranch,
  AlertTriangle,
} from 'lucide-react';
import type {
  CourseNode,
  DependencyEdge,
  GraphAnalysisReport,
} from '@shared/types';
import {
  getTransitiveDependents,
  getTransitivePrerequisites,
} from '@shared/graph';

interface DependencyGraphProps {
  courses: CourseNode[];
  edges: DependencyEdge[];
  analysis: GraphAnalysisReport;
  selectedCourse: string | null;
  onSelectCourse: (code: string | null) => void;
  highlightedRemoved?: string[];
  highlightedAffected?: string[];
}

const NODE_WIDTH = 196;
const NODE_HEIGHT = 72;
const COL_GAP = 76;
const ROW_GAP = 26;
const PADDING_X = 48;
const PADDING_Y = 48;

export function DependencyGraph({
  courses,
  edges,
  analysis,
  selectedCourse,
  onSelectCourse,
  highlightedRemoved = [],
  highlightedAffected = [],
}: DependencyGraphProps) {
  const [zoom, setZoom] = useState(1);
  const [showCriticalPath, setShowCriticalPath] = useState(true);

  const courseMap = useMemo(
    () => new Map(courses.map((c) => [c.code, c])),
    [courses]
  );

  const layout = useMemo(() => {
    const byLayer = new Map<number, typeof analysis.layers>();
    for (const item of analysis.layers) {
      const arr = byLayer.get(item.layer) ?? [];
      arr.push(item);
      byLayer.set(item.layer, arr);
    }

    const layerKeys = [...byLayer.keys()].sort((a, b) => a - b);
    const maxRows = Math.max(
      1,
      ...layerKeys.map((k) => byLayer.get(k)!.length)
    );
    const totalHeight =
      PADDING_Y * 2 + maxRows * NODE_HEIGHT + (maxRows - 1) * ROW_GAP;
    const totalWidth =
      PADDING_X * 2 +
      Math.max(1, layerKeys.length) * NODE_WIDTH +
      Math.max(0, layerKeys.length - 1) * COL_GAP;

    const positions = new Map<
      string,
      { x: number; y: number; layer: number; isCycleMember: boolean }
    >();

    layerKeys.forEach((layerIdx, colIdx) => {
      const items = byLayer.get(layerIdx)!;
      const colHeight =
        items.length * NODE_HEIGHT + (items.length - 1) * ROW_GAP;
      const startY = (totalHeight - colHeight) / 2;
      const x = PADDING_X + colIdx * (NODE_WIDTH + COL_GAP);
      items.forEach((item, rowIdx) => {
        positions.set(item.code, {
          x,
          y: startY + rowIdx * (NODE_HEIGHT + ROW_GAP),
          layer: layerIdx,
          isCycleMember: item.isCycleMember,
        });
      });
    });

    return { positions, totalWidth, totalHeight, layerKeys };
  }, [analysis]);

  const criticalEdgeSet = useMemo(() => {
    const s = new Set<string>();
    for (let i = 0; i < analysis.criticalPath.length - 1; i += 1) {
      s.add(`${analysis.criticalPath[i]}->${analysis.criticalPath[i + 1]}`);
    }
    return s;
  }, [analysis.criticalPath]);

  const cycleNodeSet = useMemo(() => {
    const s = new Set<string>();
    for (const c of analysis.cycles) {
      for (const n of c.nodes) s.add(n);
    }
    return s;
  }, [analysis.cycles]);

  const removedSet = useMemo(
    () => new Set(highlightedRemoved),
    [highlightedRemoved]
  );
  const affectedSet = useMemo(
    () => new Set(highlightedAffected),
    [highlightedAffected]
  );

  const selectionContext = useMemo(() => {
    if (!selectedCourse || !courseMap.has(selectedCourse)) {
      return {
        prereqs: new Set<string>(),
        dependents: new Set<string>(),
      };
    }
    const prereqs = new Set(
      getTransitivePrerequisites(courses, edges, selectedCourse).map(
        (x) => x.code
      )
    );
    const dependents = new Set(
      getTransitiveDependents(courses, edges, [selectedCourse]).map(
        (x) => x.code
      )
    );
    return { prereqs, dependents };
  }, [selectedCourse, courses, edges, courseMap]);

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <GitBranch className="h-10 w-10 text-slate-300" />
        <h3 className="mt-3 text-sm font-semibold text-slate-800">
          No courses in this snapshot yet
        </h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500">
          Open the Courses &amp; Edges tab or Edit Draft to add courses and
          prerequisite links. The topological dependency graph renders
          automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
            Critical Path ({analysis.criticalPathLength})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
            Upstream Prereqs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Downstream Impact
          </span>
          {!analysis.isDAG && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
              <AlertTriangle className="h-3 w-3" />
              {analysis.cycles.length} cycle(s)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={showCriticalPath}
              onChange={(e) => setShowCriticalPath(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Critical path
          </label>
          <div className="h-4 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}
            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[3.2rem] text-center font-mono text-[11px] text-slate-600">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              onSelectCourse(null);
            }}
            className="rounded-md border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-100"
            title="Reset zoom and selection"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable SVG Canvas */}
      <div className="overflow-auto bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:18px_18px] p-3">
        <svg
          width={Math.max(640, layout.totalWidth * zoom)}
          height={Math.max(300, layout.totalHeight * zoom)}
          viewBox={`0 0 ${layout.totalWidth} ${layout.totalHeight}`}
          className="mx-auto block select-none"
          role="img"
          aria-label="Curriculum prerequisite dependency graph"
        >
          <defs>
            <marker
              id="arrow-default"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L8,4 L0,7 Z" fill="#94a3b8" />
            </marker>
            <marker
              id="arrow-critical"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L8,4 L0,7 Z" fill="#4f46e5" />
            </marker>
            <marker
              id="arrow-cycle"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L8,4 L0,7 Z" fill="#e11d48" />
            </marker>
            <marker
              id="arrow-impact"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L8,4 L0,7 Z" fill="#d97706" />
            </marker>
            <marker
              id="arrow-prereq"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M0,1 L8,4 L0,7 Z" fill="#0284c7" />
            </marker>
          </defs>

          {/* Subtle layer headers */}
          {layout.layerKeys.map((layerKey, colIdx) => {
            const x = PADDING_X + colIdx * (NODE_WIDTH + COL_GAP) + NODE_WIDTH / 2;
            return (
              <text
                key={`layer-${layerKey}`}
                x={x}
                y={24}
                textAnchor="middle"
                fill="#64748b"
                fontSize={10}
                fontWeight={600}
                letterSpacing="0.06em"
              >
                {`LAYER ${layerKey + 1}`}
              </text>
            );
          })}

          {/* Edges */}
          {edges.map((edge, idx) => {
            const src = layout.positions.get(edge.prerequisiteCode);
            const dst = layout.positions.get(edge.courseCode);
            if (!src || !dst) return null;

            const isSelf = edge.prerequisiteCode === edge.courseCode;
            const isCycleEdge =
              isSelf ||
              (cycleNodeSet.has(edge.prerequisiteCode) &&
                cycleNodeSet.has(edge.courseCode));
            const isCritical =
              showCriticalPath &&
              analysis.isDAG &&
              criticalEdgeSet.has(`${edge.prerequisiteCode}->${edge.courseCode}`);

            const isImpactEdge =
              (removedSet.has(edge.prerequisiteCode) ||
                affectedSet.has(edge.prerequisiteCode)) &&
              affectedSet.has(edge.courseCode);

            const isSelectedDownstream =
              selectedCourse &&
              (edge.prerequisiteCode === selectedCourse ||
                selectionContext.dependents.has(edge.prerequisiteCode)) &&
              selectionContext.dependents.has(edge.courseCode);

            const isSelectedUpstream =
              selectedCourse &&
              selectionContext.prereqs.has(edge.prerequisiteCode) &&
              (edge.courseCode === selectedCourse ||
                selectionContext.prereqs.has(edge.courseCode));

            const dimmed =
              selectedCourse !== null &&
              !isSelectedDownstream &&
              !isSelectedUpstream;

            let stroke = '#94a3b8';
            let strokeWidth = 1.6;
            let marker = 'url(#arrow-default)';

            if (isCycleEdge) {
              stroke = '#e11d48';
              strokeWidth = 2.4;
              marker = 'url(#arrow-cycle)';
            } else if (isImpactEdge || isSelectedDownstream) {
              stroke = '#d97706';
              strokeWidth = 2.4;
              marker = 'url(#arrow-impact)';
            } else if (isSelectedUpstream) {
              stroke = '#0284c7';
              strokeWidth = 2.3;
              marker = 'url(#arrow-prereq)';
            } else if (isCritical) {
              stroke = '#4f46e5';
              strokeWidth = 2.3;
              marker = 'url(#arrow-critical)';
            }

            const dashArray = edge.type === 'COREQUISITE' ? '5 4' : undefined;

            if (isSelf) {
              const cx = src.x + NODE_WIDTH / 2;
              const cy = src.y;
              return (
                <path
                  key={`edge-${idx}`}
                  d={`M ${cx - 24} ${cy} C ${cx - 40} ${cy - 42}, ${cx + 40} ${cy - 42}, ${cx + 24} ${cy}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  markerEnd={marker}
                />
              );
            }

            const startX = src.x + NODE_WIDTH;
            const startY = src.y + NODE_HEIGHT / 2;
            const endX = dst.x;
            const endY = dst.y + NODE_HEIGHT / 2;
            const dx = Math.max(40, Math.abs(endX - startX) * 0.45);
            const pathD =
              endX >= startX
                ? `M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`
                : `M ${src.x} ${startY} C ${src.x - 50} ${startY - 70}, ${dst.x + NODE_WIDTH + 50} ${endY - 70}, ${dst.x + NODE_WIDTH} ${endY}`;

            return (
              <path
                key={`edge-${idx}-${edge.prerequisiteCode}-${edge.courseCode}`}
                d={pathD}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeOpacity={dimmed ? 0.2 : 0.92}
                markerEnd={marker}
              />
            );
          })}

          {/* Nodes */}
          {courses.map((course) => {
            const pos = layout.positions.get(course.code);
            if (!pos) return null;

            const isSelected = selectedCourse === course.code;
            const isPrereq = selectionContext.prereqs.has(course.code);
            const isDep = selectionContext.dependents.has(course.code);
            const isRemoved = removedSet.has(course.code);
            const isAffected = affectedSet.has(course.code);
            const isCycle = pos.isCycleMember;
            const dimmed =
              selectedCourse !== null && !isSelected && !isPrereq && !isDep;

            let fill = '#ffffff';
            let stroke = '#cbd5e1';
            let strokeWidth = 1.4;
            let badgeBg = '#f1f5f9';
            let badgeText = '#475569';

            if (course.category === 'CAPSTONE') {
              badgeBg = '#ede9fe';
              badgeText = '#5b21b6';
            } else if (course.category === 'FOUNDATION') {
              badgeBg = '#e0f2fe';
              badgeText = '#075985';
            } else if (course.category === 'ELECTIVE') {
              badgeBg = '#ecfdf5';
              badgeText = '#065f46';
            }

            if (isRemoved) {
              fill = '#fff1f2';
              stroke = '#e11d48';
              strokeWidth = 2.4;
            } else if (isCycle) {
              fill = '#fff1f2';
              stroke = '#e11d48';
              strokeWidth = 2.2;
            } else if (isSelected) {
              fill = '#eef2ff';
              stroke = '#4f46e5';
              strokeWidth = 2.5;
            } else if (isAffected || isDep) {
              fill = '#fffbeb';
              stroke = '#f59e0b';
              strokeWidth = 2;
            } else if (isPrereq) {
              fill = '#f0f9ff';
              stroke = '#0284c7';
              strokeWidth = 2;
            }

            const titleText =
              course.title.length > 27
                ? `${course.title.slice(0, 26)}…`
                : course.title;

            return (
              <g
                key={course.code}
                transform={`translate(${pos.x}, ${pos.y})`}
                onClick={() =>
                  onSelectCourse(isSelected ? null : course.code)
                }
                style={{ cursor: 'pointer', opacity: dimmed ? 0.35 : 1 }}
              >
                <rect
                  width={NODE_WIDTH}
                  height={NODE_HEIGHT}
                  rx={10}
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                />
                <text
                  x={11}
                  y={22}
                  fill="#0f172a"
                  fontSize={12}
                  fontWeight={700}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {course.code}
                </text>
                <rect
                  x={NODE_WIDTH - 76}
                  y={9}
                  width={66}
                  height={17}
                  rx={4}
                  fill={badgeBg}
                />
                <text
                  x={NODE_WIDTH - 43}
                  y={20.5}
                  textAnchor="middle"
                  fill={badgeText}
                  fontSize={8.5}
                  fontWeight={700}
                >
                  {course.category}
                </text>
                <text
                  x={11}
                  y={42}
                  fill="#334155"
                  fontSize={11}
                  fontWeight={500}
                >
                  {titleText}
                </text>
                <text x={11} y={59} fill="#64748b" fontSize={10}>
                  {`Sem ${course.semester} · ${course.credits} cr`}
                </text>
                {isRemoved && (
                  <text
                    x={NODE_WIDTH - 10}
                    y={59}
                    textAnchor="end"
                    fill="#be123c"
                    fontSize={9.5}
                    fontWeight={700}
                  >
                    REMOVED
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
