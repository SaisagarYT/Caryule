import { create } from 'zustand';
import type {
  AgentTargetElement,
  ExecutionMode,
  HITLRequest,
  KnowledgeItem,
  ObstacleAlert,
  SecurityPolicySettings,
  SubTask,
  TaskRun,
  TaskStep,
  WorkspaceSpace,
} from '../types/agent';

const SPACE_STORAGE_KEY = 'carule-active-space';
const SECURITY_STORAGE_KEY = 'carule-security-policy';
const MODE_STORAGE_KEY = 'carule-execution-mode';
const BACKEND_URL_KEY = 'carule-backend-url';

const DEFAULT_SPACES: WorkspaceSpace[] = [
  {
    id: 'space-default',
    name: 'Default',
    partition: 'persist:default',
    description: 'Primary browser session shared across standard tabs.',
    activeAccounts: ['user@carule.local'],
  },
  {
    id: 'space-work',
    name: 'Work',
    partition: 'persist:work',
    description: 'Isolated workspace partition for GitHub, Jira, and enterprise mail.',
    activeAccounts: ['saisankar@workspace.dev'],
  },
  {
    id: 'space-personal',
    name: 'Personal',
    partition: 'persist:personal',
    description: 'Separate cookie jar for personal Gmail, docs, and bookings.',
    activeAccounts: ['personal@gmail.com'],
  },
  {
    id: 'space-research',
    name: 'Research',
    partition: 'persist:research',
    description: 'Clean epistemic sandbox for multi-paper and benchmark tasks.',
    activeAccounts: [],
  },
];

const DEFAULT_SECURITY_POLICY: SecurityPolicySettings = {
  ssrfGuard: true,
  hitlMode: 'payments_and_submits',
  infisicalConnected: true,
  allowLoopbackDev: true,
};

const safeGetStorage = (key: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const safeSetStorage = (key: string, val: string) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, val);
  } catch {
    // ignore storage errors
  }
};

const loadSecurityPolicy = (): SecurityPolicySettings => {
  const raw = safeGetStorage(SECURITY_STORAGE_KEY);
  if (!raw) return DEFAULT_SECURITY_POLICY;
  try {
    return { ...DEFAULT_SECURITY_POLICY, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SECURITY_POLICY;
  }
};

const nowTs = Date.now();

const SEED_RUN: TaskRun = {
  id: 'run-seed-1',
  goal: 'Check GitHub issues, scan inbox deadlines, and update project sheet',
  intent: 'multi_task_web',
  intentReason: 'Detected multi-application authenticated workflow across GitHub, Mail, and Sheets.',
  model: 'magic',
  spaceId: 'space-work',
  status: 'completed',
  createdAt: new Date(nowTs - 180000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  startedAt: nowTs - 184200,
  finishedAt: nowTs - 180000,
  subTasks: [
    {
      id: 'sub-seed-1',
      title: 'Inspect open issues & priority labels',
      targetApp: 'GitHub',
      targetUrl: 'https://github.com/issues',
      contextId: 'ctx-1',
      spaceId: 'space-work',
      phase: 'completed',
      progress: 100,
      currentAction: 'Verified 3 priority issues',
      startedAt: nowTs - 184200,
      finishedAt: nowTs - 180500,
      sequentialEstimateMs: 3700,
      extractedSummary: '3 high-priority frontend/IPC issues queued for this sprint.',
      extractedFields: { Source: 'GitHub Issues', Items: '3 open issues', State: 'Verified' },
      citations: [{ label: 'GitHub Issues', url: 'https://github.com/issues' }],
      steps: [
        {
          id: 'step-s1-1',
          phase: 'planner',
          action: 'Plan GitHub issue extraction',
          toolName: 'planner.decompose',
          detail: 'Isolate ctx-1 in persist:work and target assigned issue list.',
          status: 'verified',
          durationMs: 420,
          timestamp: '17:20',
        },
        {
          id: 'step-s1-2',
          phase: 'browser',
          action: 'Filter priority issues',
          toolName: 'dom.click',
          mmid: '#14',
          url: 'https://github.com/issues',
          detail: 'Clicked label filter [mmid:#14] and extracted visible rows.',
          status: 'verified',
          durationMs: 2100,
          timestamp: '17:20',
        },
        {
          id: 'step-s1-3',
          phase: 'critique',
          action: 'Validate issue count & assignees',
          toolName: 'critique.verifyDom',
          detail: 'Confirmed DOM state matches 3 extracted records with zero missed rows.',
          status: 'verified',
          durationMs: 1180,
          timestamp: '17:20',
        },
      ],
    },
    {
      id: 'sub-seed-2',
      title: 'Extract review deadlines from Mail',
      targetApp: 'Gmail',
      targetUrl: 'https://mail.google.com',
      contextId: 'ctx-2',
      spaceId: 'space-work',
      phase: 'completed',
      progress: 100,
      currentAction: 'Captured Friday deadline notice',
      startedAt: nowTs - 184200,
      finishedAt: nowTs - 180000,
      sequentialEstimateMs: 4200,
      extractedSummary: 'Found advisor review milestone scheduled for Friday 18:00.',
      extractedFields: { Source: 'Gmail Inbox', Items: '2 deadline emails', State: 'Verified' },
      citations: [{ label: 'Gmail Workspace', url: 'https://mail.google.com' }],
      steps: [
        {
          id: 'step-s2-1',
          phase: 'planner',
          action: 'Target unread project messages',
          toolName: 'planner.decompose',
          detail: 'Spawn isolated ctx-2 for inbox query without touching ctx-1.',
          status: 'verified',
          durationMs: 390,
          timestamp: '17:20',
        },
        {
          id: 'step-s2-2',
          phase: 'browser',
          action: 'Read review thread snippet',
          toolName: 'dom.extract',
          mmid: '#27',
          url: 'https://mail.google.com',
          detail: 'Extracted submission timestamps and review checklist items.',
          status: 'verified',
          durationMs: 2650,
          timestamp: '17:20',
        },
        {
          id: 'step-s2-3',
          phase: 'critique',
          action: 'Verify date consistency',
          toolName: 'critique.verifyGoal',
          detail: 'Validated Friday 18:00 timestamp against email header metadata.',
          status: 'verified',
          durationMs: 1160,
          timestamp: '17:20',
        },
      ],
    },
  ],
  aggregatedResult: {
    summary:
      'Completed concurrent inspection across GitHub (ctx-1) and Gmail (ctx-2), syncing 3 open sprint issues with the Friday 18:00 advisor review milestone.',
    bullets: [
      'GitHub (ctx-1): Verified 3 open high-priority issues ready for sprint tracking.',
      'Gmail (ctx-2): Extracted Friday 18:00 review milestone and checklist items concurrently.',
      'No cross-context state leakage occurred between isolated browser contexts.',
    ],
    table: {
      columns: ['Context', 'Application', 'Extracted Result', 'Status'],
      rows: [
        ['ctx-1', 'GitHub', '3 priority issues extracted', 'Verified'],
        ['ctx-2', 'Gmail', 'Friday 18:00 review deadline captured', 'Verified'],
      ],
    },
    citations: [
      { label: 'GitHub Issues', url: 'https://github.com/issues' },
      { label: 'Gmail Workspace', url: 'https://mail.google.com' },
    ],
    markdown:
      '## Concurrent Run Summary\n\n- **GitHub (`ctx-1`)**: 3 priority issues extracted\n- **Gmail (`ctx-2`)**: Friday 18:00 review deadline captured\n',
  },
  metrics: {
    concurrentDurationMs: 4200,
    sequentialEstimateMs: 7900,
    timeSavedMs: 3700,
    speedupPercent: 47,
    totalSteps: 6,
    recoveredSteps: 0,
    tokenBudgetUsed: 1840,
    tokenBudgetLimit: 16000,
  },
};

const SEED_KNOWLEDGE: KnowledgeItem[] = [
  {
    id: 'know-1',
    title: 'Sprint Milestone & Issue Alignment',
    sourceUrl: 'https://github.com/issues',
    summary: '3 open sprint items synced with Friday 18:00 advisor review milestone.',
    tags: ['github', 'gmail', 'concurrent-run'],
    savedAt: SEED_RUN.createdAt,
    runId: SEED_RUN.id,
  },
];

export interface AgentStoreState {
  runs: TaskRun[];
  activeRunId: string | null;
  pendingHitl: HITLRequest[];
  obstacles: ObstacleAlert[];
  selectedElementTarget: AgentTargetElement | null;
  knowledgeItems: KnowledgeItem[];
  spaces: WorkspaceSpace[];
  activeSpaceId: string;
  securityPolicy: SecurityPolicySettings;
  executionMode: ExecutionMode;
  backendUrl: string;

  setActiveRunId: (runId: string | null) => void;
  upsertRun: (run: TaskRun) => void;
  updateRun: (runId: string, updater: (run: TaskRun) => TaskRun) => void;
  updateSubTask: (runId: string, subTaskId: string, updater: (sub: SubTask) => SubTask) => void;
  appendSubTaskStep: (runId: string, subTaskId: string, step: TaskStep) => void;
  enqueueHitl: (item: HITLRequest) => void;
  removeHitl: (hitlId: string) => void;
  addObstacle: (alert: ObstacleAlert) => void;
  removeObstacle: (alertId: string) => void;
  setSelectedElementTarget: (target: AgentTargetElement | null) => void;
  addKnowledgeItem: (item: KnowledgeItem) => void;
  removeKnowledgeItem: (id: string) => void;
  createSpace: (name: string, description: string) => void;
  setActiveSpace: (spaceId: string) => void;
  updateSecurityPolicy: (updates: Partial<SecurityPolicySettings>) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setBackendUrl: (url: string) => void;
  clearRuns: () => void;
}

export const useAgentStore = create<AgentStoreState>((set) => ({
  runs: [SEED_RUN],
  activeRunId: SEED_RUN.id,
  pendingHitl: [],
  obstacles: [],
  selectedElementTarget: null,
  knowledgeItems: SEED_KNOWLEDGE,
  spaces: DEFAULT_SPACES,
  activeSpaceId: safeGetStorage(SPACE_STORAGE_KEY) || 'space-default',
  securityPolicy: loadSecurityPolicy(),
  executionMode: (safeGetStorage(MODE_STORAGE_KEY) as ExecutionMode) || 'simulation',
  backendUrl: safeGetStorage(BACKEND_URL_KEY) || 'http://localhost:8000',

  setActiveRunId: (runId) => set({ activeRunId: runId }),

  upsertRun: (run) =>
    set((state) => {
      const exists = state.runs.some((r) => r.id === run.id);
      return {
        runs: exists ? state.runs.map((r) => (r.id === run.id ? run : r)) : [run, ...state.runs],
        activeRunId: run.id,
      };
    }),

  updateRun: (runId, updater) =>
    set((state) => ({
      runs: state.runs.map((r) => (r.id === runId ? updater(r) : r)),
    })),

  updateSubTask: (runId, subTaskId, updater) =>
    set((state) => ({
      runs: state.runs.map((run) =>
        run.id === runId
          ? {
              ...run,
              subTasks: run.subTasks.map((sub) => (sub.id === subTaskId ? updater(sub) : sub)),
            }
          : run
      ),
    })),

  appendSubTaskStep: (runId, subTaskId, step) =>
    set((state) => ({
      runs: state.runs.map((run) =>
        run.id === runId
          ? {
              ...run,
              subTasks: run.subTasks.map((sub) =>
                sub.id === subTaskId ? { ...sub, steps: [...sub.steps, step] } : sub
              ),
            }
          : run
      ),
    })),

  enqueueHitl: (item) =>
    set((state) => ({
      pendingHitl: [...state.pendingHitl, item],
    })),

  removeHitl: (hitlId) =>
    set((state) => ({
      pendingHitl: state.pendingHitl.filter((h) => h.id !== hitlId),
    })),

  addObstacle: (alert) =>
    set((state) => ({
      obstacles: [...state.obstacles, alert],
    })),

  removeObstacle: (alertId) =>
    set((state) => ({
      obstacles: state.obstacles.filter((o) => o.id !== alertId),
    })),

  setSelectedElementTarget: (target) => set({ selectedElementTarget: target }),

  addKnowledgeItem: (item) =>
    set((state) => ({
      knowledgeItems: [item, ...state.knowledgeItems].slice(0, 30),
    })),

  removeKnowledgeItem: (id) =>
    set((state) => ({
      knowledgeItems: state.knowledgeItems.filter((k) => k.id !== id),
    })),

  createSpace: (name, description) =>
    set((state) => {
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'custom';
      const newSpace: WorkspaceSpace = {
        id: `space-${slug}-${Date.now().toString(36)}`,
        name: name.trim(),
        partition: `persist:${slug}`,
        description: description.trim() || 'Isolated browser session partition.',
        activeAccounts: [],
      };
      safeSetStorage(SPACE_STORAGE_KEY, newSpace.id);
      return {
        spaces: [...state.spaces, newSpace],
        activeSpaceId: newSpace.id,
      };
    }),

  setActiveSpace: (spaceId) => {
    safeSetStorage(SPACE_STORAGE_KEY, spaceId);
    set({ activeSpaceId: spaceId });
  },

  updateSecurityPolicy: (updates) =>
    set((state) => {
      const next = { ...state.securityPolicy, ...updates };
      safeSetStorage(SECURITY_STORAGE_KEY, JSON.stringify(next));
      return { securityPolicy: next };
    }),

  setExecutionMode: (mode) => {
    safeSetStorage(MODE_STORAGE_KEY, mode);
    set({ executionMode: mode });
  },

  setBackendUrl: (url) => {
    const clean = url.trim() || 'http://localhost:8000';
    safeSetStorage(BACKEND_URL_KEY, clean);
    set({ backendUrl: clean });
  },

  clearRuns: () => set({ runs: [], activeRunId: null, pendingHitl: [], obstacles: [] }),
}));
