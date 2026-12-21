import { z } from 'zod';

const BaseScenarioFields = {
  id: z.string().min(3).regex(/^[a-z0-9_]+$/),
  title: z.string().min(1),
  prompt: z.string().min(1),
  trace_success: z.string().min(1),
  trace_fail: z.string().min(1),
  explanation: z.string().min(1),
  reward_tokens: z.number().int().positive().default(120),
};

// 1. CODE_SNIPER
const RawCodeSniperSchema = z.object({
  ...BaseScenarioFields,
  engine: z.literal('CODE_SNIPER'),
  code_lines: z.array(z.string()).min(3).max(15),
  fix_line: z.number().int().min(1),
  options: z.array(z.string().min(1)).min(2).max(5),
  answer_idx: z.number().int().min(0),
  buff_hooks: z
    .object({
      hint_lines: z.array(z.number().int().min(1)).default([]),
    })
    .default({ hint_lines: [] }),
});

export const CodeSniperScenarioSchema = RawCodeSniperSchema.superRefine((data, ctx) => {
  if (data.fix_line > data.code_lines.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fix_line'],
      message: `fix_line (${data.fix_line}) exceeds code_lines.length (${data.code_lines.length})`,
    });
  }
  if (data.answer_idx >= data.options.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['answer_idx'],
      message: `answer_idx (${data.answer_idx}) out of bounds for options (${data.options.length})`,
    });
  }
  for (const line of data.buff_hooks.hint_lines) {
    if (line > data.code_lines.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['buff_hooks', 'hint_lines'],
        message: `hint_line (${line}) exceeds code_lines.length (${data.code_lines.length})`,
      });
    }
  }
});

// 2. TUNING_CONSOLE
export const TuningParamSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    unit: z.string().default(''),
    min: z.number().finite(),
    max: z.number().finite(),
    step: z.number().positive().finite(),
    initial: z.number().finite(),
    safe_range: z.tuple([z.number().finite(), z.number().finite()]),
  })
  .superRefine((p, ctx) => {
    const [low, high] = p.safe_range;
    if (!(p.min <= low && low < high && high <= p.max)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['safe_range'],
        message: `Expected min (${p.min}) <= safe_range[0] (${low}) < safe_range[1] (${high}) <= max (${p.max})`,
      });
    }
    if (p.initial < p.min || p.initial > p.max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['initial'],
        message: `initial (${p.initial}) must be within [${p.min}, ${p.max}]`,
      });
    }
  });

export const TuningConsoleScenarioSchema = z.object({
  ...BaseScenarioFields,
  engine: z.literal('TUNING_CONSOLE'),
  params: z.array(TuningParamSchema).min(1).max(4),
  buff_hooks: z
    .object({
      safe_range_bonus: z.number().min(0).max(0.5).default(0.2),
    })
    .default({ safe_range_bonus: 0.2 }),
});

// 3. GRAPH_WIRING (v0.8 / v1.0)
export const GraphNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  x: z.number().min(0).max(100), // percentage position on canvas
  y: z.number().min(0).max(100),
  role: z.enum(['start', 'end', 'node']).default('node'),
});

export const GraphEdgeSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
});

export const GraphWiringScenarioSchema = z.object({
  ...BaseScenarioFields,
  engine: z.literal('GRAPH_WIRING'),
  nodes: z.array(GraphNodeSchema).min(3).max(8),
  initial_edges: z.array(GraphEdgeSchema).default([]),
  required_edges: z.array(z.tuple([z.string(), z.string()])).default([]),
  forbidden_edges: z.array(z.tuple([z.string(), z.string()])).default([]),
  start_node: z.string().min(1),
  end_node: z.string().min(1),
  allow_cycle: z.boolean().default(false),
  buff_hooks: z
    .object({
      auto_cut_edge_id: z.string().optional(),
    })
    .default({}),
});

// 4. TRAFFIC_DEFENSE (v0.8 / v1.0)
export const TrafficTargetSchema = z.enum(['DISCARD', 'CACHE', 'LLM']);

export const TrafficPacketSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  tag: z.string().min(1),
  target: TrafficTargetSchema,
});

export const TrafficDefenseScenarioSchema = z.object({
  ...BaseScenarioFields,
  engine: z.literal('TRAFFIC_DEFENSE'),
  packets: z.array(TrafficPacketSchema).min(4).max(10),
  target_accuracy: z.number().min(0.5).max(1.0).default(0.85),
  buff_hooks: z
    .object({
      show_tags: z.boolean().default(true),
    })
    .default({ show_tags: true }),
});

export const ScenarioSchema = z
  .discriminatedUnion('engine', [
    RawCodeSniperSchema,
    TuningConsoleScenarioSchema,
    GraphWiringScenarioSchema,
    TrafficDefenseScenarioSchema,
  ])
  .superRefine((scenario, ctx) => {
    if (scenario.engine === 'CODE_SNIPER') {
      const check = CodeSniperScenarioSchema.safeParse(scenario);
      if (!check.success) {
        for (const issue of check.error.issues) ctx.addIssue(issue);
      }
    }
    if (scenario.engine === 'GRAPH_WIRING') {
      const nodeIds = new Set(scenario.nodes.map((n) => n.id));
      if (!nodeIds.has(scenario.start_node)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['start_node'],
          message: `start_node "${scenario.start_node}" not found in nodes`,
        });
      }
      if (!nodeIds.has(scenario.end_node)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['end_node'],
          message: `end_node "${scenario.end_node}" not found in nodes`,
        });
      }
    }
  });

export const BossSchema = z.object({
  name: z.string().min(1),
  role: z.string().default('Startup CTO'),
  hp: z.number().int().positive().default(3),
  time_limit_sec: z.number().int().min(15).max(180).default(60),
  scenario_ids: z.array(z.string().min(3)).min(1),
  cascading_modifiers: z.array(z.string()).default([]),
});

export const ChapterSchema = z
  .object({
    id: z.string().regex(/^ch\d{2}_[a-z0-9_]+$/),
    order: z.number().int().min(1),
    tier: z.number().int().min(1).max(4),
    title: z.string().min(1),
    subtitle: z.string().default(''),
    scenarios: z.array(ScenarioSchema).min(1),
    boss: BossSchema,
  })
  .superRefine((chapter, ctx) => {
    const scenarioIds = new Set(chapter.scenarios.map((s) => s.id));
    chapter.boss.scenario_ids.forEach((sid, idx) => {
      if (!scenarioIds.has(sid)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['boss', 'scenario_ids', idx],
          message: `Boss scenario_id "${sid}" not found in chapter "${chapter.id}"`,
        });
      }
    });
  });

export const ManifestSchema = z.object({
  version: z.string().min(1),
  updatedAt: z.string(),
  chapters: z.array(
    z.object({
      id: z.string(),
      file: z.string(),
      order: z.number().int().min(1),
      tier: z.number().int().min(1).max(4),
      hash: z.string(),
    })
  ),
});

export const MistakeLogSchema = z.object({
  id: z.string(),
  scenarioId: z.string(),
  chapterId: z.string(),
  title: z.string(),
  engine: z.enum(['CODE_SNIPER', 'TUNING_CONSOLE', 'GRAPH_WIRING', 'TRAFFIC_DEFENSE']),
  userInput: z.string(),
  traceFail: z.string(),
  explanation: z.string(),
  timestamp: z.number().int().nonnegative(),
});

export const DecisionVectorSchema = z.object({
  reliability: z.number().nonnegative().default(20),
  latency: z.number().nonnegative().default(20),
  cost: z.number().nonnegative().default(20),
  accuracy: z.number().nonnegative().default(20),
  velocity: z.number().nonnegative().default(20),
});

export const SaveDataSchema = z.object({
  saveVersion: z.number().int().default(3),
  userKey: z.string().min(4),
  nickname: z.string().min(1).max(20).default('AI취준생'),
  tier: z.number().int().min(1).max(4).default(1),
  tokens: z.number().finite().nonnegative().default(0),
  totalEarned: z.number().finite().nonnegative().default(0),
  hp: z.number().int().min(0).max(12).default(3),
  maxHp: z.number().int().min(1).max(12).default(3),
  gpuLevel: z.number().int().min(0).max(3).default(0),         // 0:Laptop, 1:4090, 2:A100, 3:H100
  seniorAiLevel: z.number().int().min(0).max(5).default(0),    // hint_lines
  dataEngLevel: z.number().int().min(0).max(5).default(0),     // packet_tags warning
  backendEngLevel: z.number().int().min(0).max(5).default(0),  // time +4s & auto_cut_edge_id
  mlopsLevel: z.number().int().min(0).max(5).default(0),       // 1x Auto-Rollback + offline
  housingLevel: z.number().int().min(0).max(4).default(0),     // 0:Gosiwon -> 4:Penthouse
  solvedIds: z.array(z.string()).default([]),
  solvedCount: z.number().int().nonnegative().default(0),
  attemptCount: z.number().int().nonnegative().default(0),
  consecutiveWins: z.number().int().nonnegative().default(0),
  consecutiveFails: z.number().int().nonnegative().default(0),
  playTimeSec: z.number().nonnegative().default(0),
  bestBossClearMs: z.number().int().positive().nullable().default(null),
  decisionVector: DecisionVectorSchema.default({
    reliability: 20,
    latency: 20,
    cost: 20,
    accuracy: 20,
    velocity: 20,
  }),
  weakConceptTags: z.record(z.string(), z.number().int().nonnegative()).default({}),
  githubVerifiedCount: z.number().int().nonnegative().default(0),
  onboarded: z.boolean().default(false),
  roleTrackId: z.enum(['llm_engineer', 'ax_builder', 'production_ds']).default('llm_engineer'),
  targetArchetypeId: z.string().default('ai_startup_fast'),
  preferredChapterId: z.string().default('ch01_langchain'),
  sandboxUnlockAll: z.boolean().default(true),
  mistakes: z.array(MistakeLogSchema).default([]),
  lastSavedMs: z.number().int().nonnegative().default(0),
});

export type CodeSniperScenario = z.infer<typeof CodeSniperScenarioSchema>;
export type TuningParam = z.infer<typeof TuningParamSchema>;
export type TuningConsoleScenario = z.infer<typeof TuningConsoleScenarioSchema>;
export type GraphNode = z.infer<typeof GraphNodeSchema>;
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;
export type GraphWiringScenario = z.infer<typeof GraphWiringScenarioSchema>;
export type TrafficTarget = z.infer<typeof TrafficTargetSchema>;
export type TrafficPacket = z.infer<typeof TrafficPacketSchema>;
export type TrafficDefenseScenario = z.infer<typeof TrafficDefenseScenarioSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type BossConfig = z.infer<typeof BossSchema>;
export type Chapter = z.infer<typeof ChapterSchema>;
export type ChapterManifest = z.infer<typeof ManifestSchema>;
export type MistakeLog = z.infer<typeof MistakeLogSchema>;
export type SaveData = z.infer<typeof SaveDataSchema>;
