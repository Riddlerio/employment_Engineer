import { useEffect, useState } from 'react';
import { GraphEdge, GraphWiringScenario } from '../core/schema';
import { haptics } from '../core/haptics';
import { sound } from '../core/sound';

interface GraphWiringProps {
  scenario: GraphWiringScenario;
  backendEngLevel: number;
  disabled?: boolean;
  onSubmit: (payload: { success: boolean; userInput: string }) => void;
}

function validateGraph(scenario: GraphWiringScenario, edges: GraphEdge[]): {
  ok: boolean;
  reason: string;
} {
  const edgeKeys = new Set(edges.map((e) => `${e.from}->${e.to}`));

  // 1. Forbidden edges check
  for (const [f, t] of scenario.forbidden_edges) {
    if (edgeKeys.has(`${f}->${t}`)) {
      return { ok: false, reason: `Forbidden edge remains: ${f}->${t}` };
    }
  }

  // 2. Required edges check
  for (const [f, t] of scenario.required_edges) {
    if (!edgeKeys.has(`${f}->${t}`)) {
      return { ok: false, reason: `Missing required edge: ${f}->${t}` };
    }
  }

  // Build adjacency list
  const adj = new Map<string, string[]>();
  for (const n of scenario.nodes) adj.set(n.id, []);
  for (const e of edges) {
    adj.get(e.from)?.push(e.to);
  }

  // 3. Cycle check (if disallowed)
  if (!scenario.allow_cycle) {
    const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
    const hasCycle = (u: string): boolean => {
      state.set(u, 1);
      for (const v of adj.get(u) ?? []) {
        const s = state.get(v) ?? 0;
        if (s === 1) return true;
        if (s === 0 && hasCycle(v)) return true;
      }
      state.set(u, 2);
      return false;
    };
    for (const n of scenario.nodes) {
      if ((state.get(n.id) ?? 0) === 0 && hasCycle(n.id)) {
        return { ok: false, reason: 'Infinite cycle detected in agent graph' };
      }
    }
  }

  // 4. BFS Start -> End reachability
  const visited = new Set<string>([scenario.start_node]);
  const queue: string[] = [scenario.start_node];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === scenario.end_node) {
      return { ok: true, reason: 'Valid DAG path reached END' };
    }
    for (const nxt of adj.get(cur) ?? []) {
      if (!visited.has(nxt)) {
        visited.add(nxt);
        queue.push(nxt);
      }
    }
  }

  return { ok: false, reason: `No path from ${scenario.start_node} to ${scenario.end_node}` };
}

export function GraphWiring({
  scenario,
  backendEngLevel,
  disabled = false,
  onSubmit,
}: GraphWiringProps) {
  const autoCutId =
    backendEngLevel >= 1 ? scenario.buff_hooks.auto_cut_edge_id : undefined;

  const [edges, setEdges] = useState<GraphEdge[]>(() =>
    scenario.initial_edges.filter((e) => e.id !== autoCutId)
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    setEdges(scenario.initial_edges.filter((e) => e.id !== autoCutId));
    setSelectedNodeId(null);
  }, [scenario.id, scenario.initial_edges, autoCutId]);

  const nodeMap = new Map(scenario.nodes.map((n) => [n.id, n]));

  const handleNodeTap = (nodeId: string) => {
    if (disabled) return;
    haptics.tap();
    sound.tap();

    if (selectedNodeId === null) {
      setSelectedNodeId(nodeId);
      return;
    }

    if (selectedNodeId === nodeId) {
      setSelectedNodeId(null);
      return;
    }

    // Add edge if not duplicate
    const exists = edges.some((e) => e.from === selectedNodeId && e.to === nodeId);
    if (!exists) {
      setEdges((prev) => [
        ...prev,
        { id: `e_${selectedNodeId}_${nodeId}_${Date.now()}`, from: selectedNodeId, to: nodeId },
      ]);
      haptics.medium();
    }
    setSelectedNodeId(null);
  };

  const handleEdgeCut = (edgeId: string) => {
    if (disabled) return;
    haptics.medium();
    sound.tap();
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
  };

  const handleVerify = () => {
    if (disabled) return;
    const verdict = validateGraph(scenario, edges);
    const summary = edges.map((e) => `${e.from}->${e.to}`).join(', ') || '(no edges)';
    onSubmit({
      success: verdict.ok,
      userInput: `${summary} [${verdict.reason}]`,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="rounded-xl bg-[#131B33] border border-slate-700/80 p-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#00F0FF]">
            GRAPH WIRING (BFS DAG)
          </span>
          {autoCutId && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
              BACKEND 자동 절단 적용
            </span>
          )}
        </div>
        <h3 className="text-sm font-bold text-white">{scenario.title}</h3>
        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{scenario.prompt}</p>
      </div>

      {/* Interactive Node-Edge Canvas */}
      <div className="relative h-[240px] rounded-xl bg-[#070B16] border border-slate-800 overflow-hidden">
        <div className="absolute top-2 left-3 right-3 z-20 flex justify-between text-[10px] font-mono text-slate-400 pointer-events-none">
          <span>노드 A → 노드 B 탭으로 연결</span>
          <span>선(엣지) 탭으로 절단 ✂️</span>
        </div>

        {/* SVG Edges Layer */}
        <svg className="absolute inset-0 w-full h-full z-10">
          <defs>
            <marker
              id="arrow-cyan"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#00F0FF" />
            </marker>
          </defs>
          {edges.map((edge) => {
            const fromNode = nodeMap.get(edge.from);
            const toNode = nodeMap.get(edge.to);
            if (!fromNode || !toNode) return null;
            return (
              <g
                key={edge.id}
                onClick={() => handleEdgeCut(edge.id)}
                className="cursor-pointer group"
              >
                {/* Fat transparent hitbox for mobile tap */}
                <line
                  x1={`${fromNode.x}%`}
                  y1={`${fromNode.y}%`}
                  x2={`${toNode.x}%`}
                  y2={`${toNode.y}%`}
                  stroke="transparent"
                  strokeWidth="18"
                />
                <line
                  x1={`${fromNode.x}%`}
                  y1={`${fromNode.y}%`}
                  x2={`${toNode.x}%`}
                  y2={`${toNode.y}%`}
                  stroke="#00F0FF"
                  strokeWidth="2.5"
                  markerEnd="url(#arrow-cyan)"
                  className="group-hover:stroke-[#FF2E54] transition-colors"
                />
              </g>
            );
          })}
        </svg>

        {/* Nodes Layer */}
        {scenario.nodes.map((node) => {
          const isSelected = selectedNodeId === node.id;
          const isStart = node.id === scenario.start_node;
          const isEnd = node.id === scenario.end_node;

          return (
            <button
              key={node.id}
              type="button"
              disabled={disabled}
              onClick={() => handleNodeTap(node.id)}
              style={{ left: `${node.x}%`, top: `${node.y}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 px-2.5 py-1.5 rounded-xl font-mono text-[11px] font-bold border transition active:scale-95 ${
                isSelected
                  ? 'bg-[#00F0FF] text-[#0B1020] border-white shadow-[0_0_16px_rgba(0,240,255,0.6)] scale-105'
                  : isStart
                    ? 'bg-emerald-950/90 text-emerald-300 border-emerald-400/70'
                    : isEnd
                      ? 'bg-amber-950/90 text-amber-300 border-amber-400/70'
                      : 'bg-[#131B33] text-slate-100 border-slate-600'
              }`}
            >
              {node.label}
            </button>
          );
        })}
      </div>

      {/* Edge Summary & Submit */}
      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-1">
        <span>연결된 엣지: {edges.length}개</span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setEdges(scenario.initial_edges.filter((e) => e.id !== autoCutId))}
          className="text-slate-300 underline"
        >
          그래프 초기화
        </button>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={handleVerify}
        className="w-full py-3.5 rounded-xl font-extrabold text-sm bg-[#00F0FF] text-[#0B1020] active:scale-95 transition shadow-[0_0_16px_rgba(0,240,255,0.3)]"
      >
        그래프 컴파일 &amp; 배포
      </button>
    </div>
  );
}
