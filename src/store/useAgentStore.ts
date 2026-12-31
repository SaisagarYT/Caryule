import { create } from 'zustand';
import type {
  AgentTargetElement,
  ExecutionMode,
  HITLRequest,
  KnowledgeItem,
  ObstacleAlert,
  SavedSkill,
  SecurityPolicySettings,
  SubTask,
  TabChatThread,
  TaskRun,
  TaskStep,
  VaultCredential,
  VaultPermission,
  WorkspaceSpace,
} from '../types/agent';

const SPACE_STORAGE_KEY = 'carule-active-space';
const SPACES_STORAGE_KEY = 'carule-spaces-list';
const SECURITY_STORAGE_KEY = 'carule-security-policy';
const MODE_STORAGE_KEY = 'carule-execution-mode';
const MODE_MIGRATION_KEY = 'carule-execution-mode-v2';
const BACKEND_URL_KEY = 'carule-backend-url';
const RUNS_STORAGE_KEY = 'carule-orchestrator-runs';
const VAULT_STORAGE_KEY = 'carule-local-vault';
const SKILLS_STORAGE_KEY = 'carule-local-skills';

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
  localVaultEnabled: true,
  allowLoopbackDev: true,
  askWhenStuck: true,
  tidyUpTabs: true,
  showWorkingBanner: true,
  historyRetentionDays: 30,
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
      targetUrl: 'https://github.com/explore',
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
      citations: [{ label: 'GitHub Explore', url: 'https://github.com/explore' }],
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
    {
      id: 'sub-seed-3',
      title: 'Sync sprint milestones in Project Sheet',
      targetApp: 'Google Sheets',
      targetUrl: 'https://sheets.google.com',
      contextId: 'ctx-3',
      spaceId: 'space-work',
      phase: 'completed',
      progress: 100,
      currentAction: 'Updated milestone status rows',
      startedAt: nowTs - 184200,
      finishedAt: nowTs - 180200,
      sequentialEstimateMs: 4100,
      extractedSummary: 'Synced 3 GitHub issues and Friday 18:00 deadline into Sheet rows 12–14.',
      extractedFields: { Source: 'Project Sheet', Rows: 'Rows 12–14', State: 'Verified' },
      citations: [{ label: 'Google Sheets Tracker', url: 'https://sheets.google.com' }],
      steps: [
        {
          id: 'step-s3-1',
          phase: 'planner',
          action: 'Locate sprint milestone range',
          toolName: 'planner.decompose',
          detail: 'Isolate ctx-3 in persist:work for spreadsheet row update.',
          status: 'verified',
          durationMs: 410,
          timestamp: '17:20',
        },
        {
          id: 'step-s3-2',
          phase: 'browser',
          action: 'Update status cells',
          toolName: 'sheets.updateRange',
          mmid: '#61',
          url: 'https://sheets.google.com',
          detail: 'Wrote sprint issue IDs and Friday deadline into range B12:D14.',
          status: 'verified',
          durationMs: 2520,
          timestamp: '17:20',
        },
        {
          id: 'step-s3-3',
          phase: 'critique',
          action: 'Verify cell formulas & totals',
          toolName: 'critique.verifyDom',
          detail: 'Confirmed updated cells match GitHub and Mail records.',
          status: 'verified',
          durationMs: 1170,
          timestamp: '17:20',
        },
      ],
    },
    {
      id: 'sub-seed-4',
      title: 'Cross-reference Browser Isolation spec',
      targetApp: 'Wikipedia',
      targetUrl: 'https://en.wikipedia.org/w/index.php?search=Browser+isolation',
      contextId: 'ctx-4',
      spaceId: 'space-research',
      phase: 'completed',
      progress: 100,
      currentAction: 'Summarized isolation reference notes',
      startedAt: nowTs - 184200,
      finishedAt: nowTs - 180400,
      sequentialEstimateMs: 3600,
      extractedSummary: 'Verified context partitioning guidelines for multi-session browser workers.',
      extractedFields: { Source: 'Reference Search', Citations: '2 sources', State: 'Verified' },
      citations: [
        {
          label: 'Context Isolation Reference',
          url: 'https://en.wikipedia.org/w/index.php?search=Browser+isolation',
        },
      ],
      steps: [
        {
          id: 'step-s4-1',
          phase: 'planner',
          action: 'Query reference architecture notes',
          toolName: 'planner.decompose',
          detail: 'Run read-only lookup in ctx-4 without touching persist:work.',
          status: 'verified',
          durationMs: 350,
          timestamp: '17:20',
        },
        {
          id: 'step-s4-2',
          phase: 'browser',
          action: 'Extract isolation guidelines',
          toolName: 'dom.extract',
          mmid: '#8',
          url: 'https://en.wikipedia.org/w/index.php?search=Browser+isolation',
          detail: 'Collected storage-partitioning constraints and worker limits.',
          status: 'verified',
          durationMs: 2210,
          timestamp: '17:20',
        },
        {
          id: 'step-s4-3',
          phase: 'critique',
          action: 'Cross-check citation links',
          toolName: 'critique.verifyGoal',
          detail: 'Confirmed reference metadata and attached citation.',
          status: 'verified',
          durationMs: 1040,
          timestamp: '17:20',
        },
      ],
    },
  ],
  aggregatedResult: {
    summary:
      'Completed concurrent inspection across GitHub (ctx-1), Gmail (ctx-2), Google Sheets (ctx-3), and Reference Search (ctx-4), syncing 3 open sprint issues with the Friday 18:00 advisor review milestone.',
    bullets: [
      'GitHub (ctx-1): Verified 3 open high-priority issues ready for sprint tracking.',
      'Gmail (ctx-2): Extracted Friday 18:00 review milestone and checklist items concurrently.',
      'Google Sheets (ctx-3): Synced sprint issues and deadline into project tracker rows 12–14.',
      'Reference Search (ctx-4): Cross-referenced browser context isolation constraints.',
    ],
    table: {
      columns: ['Context', 'Application', 'Extracted Result', 'Status'],
      rows: [
        ['ctx-1', 'GitHub', '3 priority issues extracted', 'Verified'],
        ['ctx-2', 'Gmail', 'Friday 18:00 review deadline captured', 'Verified'],
        ['ctx-3', 'Google Sheets', 'Rows 12–14 updated with sprint milestones', 'Verified'],
        ['ctx-4', 'Wikipedia', 'Isolation constraints verified', 'Verified'],
      ],
    },
    citations: [
      { label: 'GitHub Issues', url: 'https://github.com/issues' },
      { label: 'Gmail Workspace', url: 'https://mail.google.com' },
      { label: 'Google Sheets Tracker', url: 'https://sheets.google.com' },
      { label: 'Context Isolation Reference', url: 'carule://search?q=Playwright+browser+context+isolation' },
    ],
    markdown:
      '## Concurrent Run Summary\n\n- **GitHub (`ctx-1`)**: 3 priority issues extracted\n- **Gmail (`ctx-2`)**: Friday 18:00 review deadline captured\n- **Google Sheets (`ctx-3`)**: Rows 12–14 updated with sprint milestones\n- **Wikipedia (`ctx-4`)**: Isolation constraints verified\n',
  },
  metrics: {
    concurrentDurationMs: 4200,
    sequentialEstimateMs: 15600,
    timeSavedMs: 11400,
    speedupPercent: 73,
    totalSteps: 12,
    recoveredSteps: 0,
    tokenBudgetUsed: 2640,
    tokenBudgetLimit: 16000,
    tokensSaved: 1850,
    replayedFromSkill: false,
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

const SEED_VAULT_CREDENTIALS: VaultCredential[] = [
  {
    id: 'vault-github-work',
    domain: 'github.com',
    username: 'saisankar@workspace.dev',
    spaceId: 'space-work',
    permission: 'allow_space',
    updatedAt: 'Today',
  },
  {
    id: 'vault-gmail-personal',
    domain: 'mail.google.com',
    username: 'personal@gmail.com',
    spaceId: 'space-personal',
    permission: 'ask',
    updatedAt: 'Today',
  },
];

const SEED_SKILLS: SavedSkill[] = [
  {
    id: 'skill-sprint-sync',
    name: 'Sync Sprint GitHub Issues & Sheet',
    domain: 'github.com',
    targetUrl: 'https://github.com/explore',
    goalTemplate: 'Check GitHub issues and update sprint sheet',
    stepsCount: 6,
    estimatedTokensSaved: 2150,
    runCount: 3,
    lastRunAt: SEED_RUN.createdAt,
    createdAt: SEED_RUN.createdAt,
  },
  {
    id: 'skill-mail-deadlines',
    name: 'Extract Inbox Deadlines',
    domain: 'mail.google.com',
    targetUrl: 'https://mail.google.com',
    goalTemplate: 'Scan inbox deadlines and summarize urgent threads',
    stepsCount: 4,
    estimatedTokensSaved: 1480,
    runCount: 2,
    lastRunAt: SEED_RUN.createdAt,
    createdAt: SEED_RUN.createdAt,
  },
];

const loadStoredVault = (): VaultCredential[] => {
  const raw = safeGetStorage(VAULT_STORAGE_KEY);
  if (!raw) return SEED_VAULT_CREDENTIALS;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VaultCredential[]) : SEED_VAULT_CREDENTIALS;
  } catch {
    return SEED_VAULT_CREDENTIALS;
  }
};

const loadStoredSkills = (): SavedSkill[] => {
  const raw = safeGetStorage(SKILLS_STORAGE_KEY);
  if (!raw) return SEED_SKILLS;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedSkill[]) : SEED_SKILLS;
  } catch {
    return SEED_SKILLS;
  }
};

const loadStoredSpaces = (): WorkspaceSpace[] => {
  const raw = safeGetStorage(SPACES_STORAGE_KEY);
  if (!raw) return DEFAULT_SPACES;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_SPACES;
    const defaultsById = new Set(DEFAULT_SPACES.map((d) => d.id));
    const custom = (parsed as WorkspaceSpace[]).filter((s) => !defaultsById.has(s.id));
    return [...DEFAULT_SPACES, ...custom];
  } catch {
    return DEFAULT_SPACES;
  }
};

export interface AgentStoreState {
  runs: TaskRun[];
  activeRunId: string | null;
  pendingHitl: HITLRequest[];
  obstacles: ObstacleAlert[];
  selectedElementTarget: AgentTargetElement | null;
  knowledgeItems: KnowledgeItem[];
  vaultCredentials: VaultCredential[];
  savedSkills: SavedSkill[];
  spaces: WorkspaceSpace[];
  activeSpaceId: string;
  securityPolicy: SecurityPolicySettings;
  executionMode: ExecutionMode;
  backendUrl: string;
  tabChats: Record<string, TabChatThread>;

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
  addVaultCredential: (entry: Omit<VaultCredential, 'id' | 'updatedAt'> & { id?: string }) => string;
  updateVaultPermission: (id: string, permission: VaultPermission) => void;
  removeVaultCredential: (id: string) => void;
  saveRunAsSkill: (run: TaskRun, customName?: string) => SavedSkill;
  createManualSkill: (input: { name: string; domain: string; goalTemplate: string }) => SavedSkill;
  removeSkill: (id: string) => void;
  markSkillReplayed: (id: string) => void;
  cleanupHistoryByRetention: (days?: number) => number;
  createSpace: (name: string, description: string) => void;
  updateSpace: (spaceId: string, updates: { name: string; description?: string }) => void;
  duplicateSpace: (spaceId: string) => void;
  removeSpace: (spaceId: string) => void;
  setActiveSpace: (spaceId: string) => void;
  updateSecurityPolicy: (updates: Partial<SecurityPolicySettings>) => void;
  setExecutionMode: (mode: ExecutionMode) => void;
  setBackendUrl: (url: string) => void;
  setTabChatThread: (tabId: string, updater: (prev: TabChatThread) => TabChatThread) => void;
  clearTabChat: (tabId: string) => void;
  removeRun: (runId: string) => void;
  restoreRuns: (runsToRestore: TaskRun[], selectRunId?: string | null) => void;
  togglePinRun: (runId: string) => void;
  renameRun: (runId: string, customTitle: string) => void;
  clearCompletedRuns: () => void;
  clearRuns: () => void;
  hydrateFromBackend: () => Promise<void>;
}

const persistRuns = (runs: TaskRun[]) => {
  // Keep localStorage lightweight; full run/step payloads live in SQLite (carule.db)
  const compact = runs.slice(0, 25).map((r) => ({
    ...r,
    subTasks: r.subTasks.map((s) => ({
      ...s,
      frameDataUrl: undefined,
      steps: s.steps.slice(-4),
    })),
  }));
  safeSetStorage(RUNS_STORAGE_KEY, JSON.stringify(compact));
};

const loadStoredRuns = (): TaskRun[] => {
  const raw = safeGetStorage(RUNS_STORAGE_KEY);
  if (!raw) return [SEED_RUN];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [SEED_RUN];
    return (parsed as TaskRun[]).map((run) => {
      const wasActive = run.status === 'running' || run.status === 'waiting_hitl';
      return {
        ...run,
        status: wasActive ? 'paused' : run.status,
        subTasks: Array.isArray(run.subTasks)
          ? run.subTasks.map((sub) =>
              sub.phase === 'planner' ||
              sub.phase === 'browser' ||
              sub.phase === 'critique' ||
              sub.phase === 'recovery' ||
              sub.phase === 'waiting_hitl'
                ? { ...sub, phase: 'paused', currentAction: 'Paused (session reloaded)' }
                : sub
            )
          : [],
      };
    });
  } catch {
    return [SEED_RUN];
  }
};

export const useAgentStore = create<AgentStoreState>((set) => ({
  runs: loadStoredRuns(),
  activeRunId: null,
  pendingHitl: [],
  obstacles: [],
  selectedElementTarget: null,
  knowledgeItems: SEED_KNOWLEDGE,
  vaultCredentials: loadStoredVault(),
  savedSkills: loadStoredSkills(),
  spaces: loadStoredSpaces(),
  activeSpaceId: safeGetStorage(SPACE_STORAGE_KEY) || 'space-default',
  securityPolicy: loadSecurityPolicy(),
  executionMode: (() => {
    safeSetStorage(MODE_STORAGE_KEY, 'live');
    return 'live' as ExecutionMode;
  })(),
  backendUrl: safeGetStorage(BACKEND_URL_KEY) || 'http://localhost:8000',
  tabChats: {},

  setActiveRunId: (runId) => set({ activeRunId: runId }),

  upsertRun: (run) =>
    set((state) => {
      const exists = state.runs.some((r) => r.id === run.id);
      const next = exists
        ? state.runs.map((r) => (r.id === run.id ? run : r))
        : [run, ...state.runs];
      persistRuns(next);
      return {
        runs: next,
        activeRunId: state.activeRunId,
      };
    }),

  updateRun: (runId, updater) =>
    set((state) => {
      const next = state.runs.map((r) => (r.id === runId ? updater(r) : r));
      const updated = next.find((r) => r.id === runId);
      if (updated && updated.status !== 'running') {
        persistRuns(next);
      }
      return { runs: next };
    }),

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

  addVaultCredential: (entry) => {
    const id = entry.id || `vault-${Date.now().toString(36)}`;
    set((state) => {
      const next: VaultCredential[] = [
        {
          ...entry,
          id,
          updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...state.vaultCredentials,
      ];
      safeSetStorage(VAULT_STORAGE_KEY, JSON.stringify(next));
      return { vaultCredentials: next };
    });
    return id;
  },

  updateVaultPermission: (id, permission) =>
    set((state) => {
      const next = state.vaultCredentials.map((cred) =>
        cred.id === id
          ? {
              ...cred,
              permission,
              updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }
          : cred
      );
      safeSetStorage(VAULT_STORAGE_KEY, JSON.stringify(next));
      return { vaultCredentials: next };
    }),

  removeVaultCredential: (id) => {
    if (typeof window !== 'undefined' && window.electronAPI?.vault?.remove) {
      void window.electronAPI.vault.remove(id).catch(() => {});
    }
    set((state) => {
      const next = state.vaultCredentials.filter((c) => c.id !== id);
      safeSetStorage(VAULT_STORAGE_KEY, JSON.stringify(next));
      return { vaultCredentials: next };
    });
  },

  saveRunAsSkill: (run, customName) => {
    const primary = run.subTasks[0];
    let domain = primary?.targetApp || 'web';
    try {
      if (primary?.targetUrl && !primary.targetUrl.startsWith('carule://')) {
        domain = new URL(primary.targetUrl).hostname.replace(/^www\./, '');
      }
    } catch {
      // keep fallback label
    }
    const stepsCount = Math.max(
      1,
      run.subTasks.reduce((sum, s) => sum + s.steps.length, 0)
    );
    const created: SavedSkill = {
      id: `skill-${Date.now().toString(36)}`,
      name: (customName || run.customTitle || run.goal).slice(0, 56),
      domain,
      targetUrl: primary?.targetUrl || 'https://carule.local',
      goalTemplate: run.goal,
      stepsCount,
      estimatedTokensSaved: Math.max(850, (run.metrics?.tokenBudgetUsed || 1600) - 220),
      runCount: 1,
      lastRunAt: run.createdAt,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    set((state) => {
      const next = [created, ...state.savedSkills.filter((s) => s.goalTemplate !== created.goalTemplate)];
      safeSetStorage(SKILLS_STORAGE_KEY, JSON.stringify(next));
      return { savedSkills: next };
    });

    // Also persist to Port 8000 SQLite skill cache when in live mode
    const { executionMode, backendUrl } = useAgentStore.getState();
    if (executionMode === 'live' && typeof fetch !== 'undefined') {
      void fetch(`${backendUrl}/api/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: created.id,
          name: created.name,
          goalPattern: created.goalTemplate,
          subTasks: run.subTasks.map((st) => ({
            title: st.title,
            targetUrl: st.targetUrl,
            sensitiveAction: false,
          })),
        }),
      }).catch(() => {
        // Offline / server not running; localStorage copy is still saved
      });
    }

    return created;
  },

  createManualSkill: ({ name, domain, goalTemplate }) => {
    const cleanDomain = domain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '') || 'web';
    const created: SavedSkill = {
      id: `skill-${Date.now().toString(36)}`,
      name: name.trim(),
      domain: cleanDomain,
      targetUrl: `https://${cleanDomain}`,
      goalTemplate: goalTemplate.trim(),
      stepsCount: 3,
      estimatedTokensSaved: 1450,
      runCount: 0,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    set((state) => {
      const next = [created, ...state.savedSkills];
      safeSetStorage(SKILLS_STORAGE_KEY, JSON.stringify(next));
      return { savedSkills: next };
    });
    const { backendUrl } = useAgentStore.getState();
    if (typeof fetch !== 'undefined') {
      void fetch(`${backendUrl}/api/skills`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: created.id,
          name: created.name,
          goalPattern: created.goalTemplate,
          subTasks: [{ title: created.name, targetUrl: created.targetUrl, sensitiveAction: false }],
        }),
      }).catch(() => {});
    }
    return created;
  },

  removeSkill: (id) => {
    set((state) => {
      const next = state.savedSkills.filter((s) => s.id !== id);
      safeSetStorage(SKILLS_STORAGE_KEY, JSON.stringify(next));
      return { savedSkills: next };
    });
    const { backendUrl } = useAgentStore.getState();
    if (typeof fetch !== 'undefined') {
      void fetch(`${backendUrl}/api/skills/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    }
  },

  markSkillReplayed: (id) =>
    set((state) => {
      const next = state.savedSkills.map((s) =>
        s.id === id
          ? {
              ...s,
              runCount: s.runCount + 1,
              lastRunAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            }
          : s
      );
      safeSetStorage(SKILLS_STORAGE_KEY, JSON.stringify(next));
      return { savedSkills: next };
    }),

  cleanupHistoryByRetention: (days) => {
    let removedCount = 0;
    const removedIds: string[] = [];
    set((state) => {
      const retentionDays = days ?? state.securityPolicy.historyRetentionDays;
      const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
      const kept = state.runs.filter((r) => {
        const keep =
          r.pinned ||
          r.status === 'running' ||
          r.status === 'waiting_hitl' ||
          r.status === 'paused' ||
          r.startedAt >= cutoff;
        if (!keep) removedIds.push(r.id);
        return keep;
      });
      removedCount = state.runs.length - kept.length;
      persistRuns(kept);
      return {
        runs: kept,
        activeRunId:
          state.activeRunId && kept.some((r) => r.id === state.activeRunId)
            ? state.activeRunId
            : null,
      };
    });
    if (removedIds.length > 0 && typeof fetch !== 'undefined') {
      const { backendUrl } = useAgentStore.getState();
      void fetch(`${backendUrl}/api/runs/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: removedIds }),
      }).catch(() => {});
    }
    return removedCount;
  },

  createSpace: (name, description) =>
    set((state) => {
      const cleanName = name.trim().slice(0, 24);
      if (!cleanName) return state;
      const slug =
        cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 20) || 'custom';
      const newSpace: WorkspaceSpace = {
        id: `space-${slug}-${Date.now().toString(36)}`,
        name: cleanName,
        partition: `persist:${slug}`,
        description: description.trim() || 'Isolated browser session partition.',
        activeAccounts: [],
      };
      const nextSpaces = [...state.spaces, newSpace];
      safeSetStorage(SPACES_STORAGE_KEY, JSON.stringify(nextSpaces));
      safeSetStorage(SPACE_STORAGE_KEY, newSpace.id);
      return {
        spaces: nextSpaces,
        activeSpaceId: newSpace.id,
      };
    }),

  updateSpace: (spaceId, updates) =>
    set((state) => {
      const cleanName = updates.name.trim().slice(0, 24);
      if (!cleanName) return state;
      const nextSpaces = state.spaces.map((sp) =>
        sp.id === spaceId
          ? {
              ...sp,
              name: cleanName,
              description:
                updates.description !== undefined
                  ? updates.description.trim() || sp.description
                  : sp.description,
            }
          : sp
      );
      safeSetStorage(SPACES_STORAGE_KEY, JSON.stringify(nextSpaces));
      return { spaces: nextSpaces };
    }),

  duplicateSpace: (spaceId) =>
    set((state) => {
      const source = state.spaces.find((sp) => sp.id === spaceId);
      if (!source) return state;
      const copyName = `${source.name.slice(0, 18)} copy`.slice(0, 24);
      const slug =
        copyName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 20) || 'copy';
      const clone: WorkspaceSpace = {
        id: `space-${slug}-${Date.now().toString(36)}`,
        name: copyName,
        partition: `persist:${slug}-${Date.now().toString(36).slice(-3)}`,
        description: source.description,
        activeAccounts: [],
      };
      const nextSpaces = [...state.spaces, clone];
      safeSetStorage(SPACES_STORAGE_KEY, JSON.stringify(nextSpaces));
      safeSetStorage(SPACE_STORAGE_KEY, clone.id);
      return {
        spaces: nextSpaces,
        activeSpaceId: clone.id,
      };
    }),

  removeSpace: (spaceId) =>
    set((state) => {
      const isDefault = DEFAULT_SPACES.some((d) => d.id === spaceId);
      if (isDefault) return state;
      const nextSpaces = state.spaces.filter((s) => s.id !== spaceId);
      const nextActive = state.activeSpaceId === spaceId ? 'space-default' : state.activeSpaceId;
      safeSetStorage(SPACES_STORAGE_KEY, JSON.stringify(nextSpaces));
      safeSetStorage(SPACE_STORAGE_KEY, nextActive);
      return {
        spaces: nextSpaces,
        activeSpaceId: nextActive,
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

  setTabChatThread: (tabId, updater) =>
    set((state) => {
      const existing: TabChatThread = state.tabChats[tabId] || {
        tabId,
        contextName: 'Active Tab',
        isCustomContext: false,
        activeRunId: null,
        messages: [],
        updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      return {
        tabChats: {
          ...state.tabChats,
          [tabId]: updater(existing),
        },
      };
    }),

  clearTabChat: (tabId) =>
    set((state) => {
      const next = { ...state.tabChats };
      delete next[tabId];
      return { tabChats: next };
    }),

  removeRun: (runId) => {
    set((state) => {
      const next = state.runs.filter((r) => r.id !== runId);
      persistRuns(next);
      return {
        runs: next,
        activeRunId: state.activeRunId === runId ? null : state.activeRunId,
      };
    });
    if (typeof fetch !== 'undefined') {
      const { backendUrl } = useAgentStore.getState();
      void fetch(`${backendUrl}/api/runs/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [runId] }),
      }).catch(() => {});
    }
  },

  restoreRuns: (runsToRestore, selectRunId) =>
    set((state) => {
      const existingIds = new Set(state.runs.map((r) => r.id));
      const merged = [...state.runs];
      runsToRestore.forEach((r) => {
        if (!existingIds.has(r.id)) {
          merged.push(r);
        }
      });
      merged.sort((a, b) => b.startedAt - a.startedAt);
      persistRuns(merged);
      return {
        runs: merged,
        activeRunId: selectRunId !== undefined ? selectRunId : state.activeRunId,
      };
    }),

  togglePinRun: (runId) =>
    set((state) => {
      const next = state.runs.map((r) =>
        r.id === runId ? { ...r, pinned: !r.pinned } : r
      );
      persistRuns(next);
      return { runs: next };
    }),

  renameRun: (runId, customTitle) =>
    set((state) => {
      const trimmed = customTitle.trim();
      const next = state.runs.map((r) =>
        r.id === runId ? { ...r, customTitle: trimmed || undefined } : r
      );
      persistRuns(next);
      return { runs: next };
    }),

  clearCompletedRuns: () => {
    set((state) => {
      const remaining = state.runs.filter(
        (r) =>
          r.pinned ||
          r.status === 'running' ||
          r.status === 'waiting_hitl' ||
          r.status === 'paused'
      );
      persistRuns(remaining);
      const stillActive = state.activeRunId && remaining.some((r) => r.id === state.activeRunId);
      return {
        runs: remaining,
        activeRunId: stillActive ? state.activeRunId : null,
      };
    });
    if (typeof fetch !== 'undefined') {
      const { backendUrl } = useAgentStore.getState();
      void fetch(`${backendUrl}/api/runs/clear-completed`, { method: 'POST' }).catch(() => {});
    }
  },

  clearRuns: () => {
    const allIds = useAgentStore.getState().runs.map((r) => r.id);
    persistRuns([]);
    set({ runs: [], activeRunId: null, pendingHitl: [], obstacles: [], tabChats: {} });
    if (allIds.length > 0 && typeof fetch !== 'undefined') {
      const { backendUrl } = useAgentStore.getState();
      void fetch(`${backendUrl}/api/runs/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: allIds }),
      }).catch(() => {});
    }
  },

  hydrateFromBackend: async () => {
    if (typeof fetch === 'undefined') return;
    const { backendUrl } = useAgentStore.getState();
    try {
      const [runsRes, skillsRes] = await Promise.all([
        fetch(`${backendUrl}/api/runs`).catch(() => null),
        fetch(`${backendUrl}/api/skills`).catch(() => null),
      ]);

      if (runsRes?.ok) {
        const runsData = await runsRes.json();
        const dbRuns = Array.isArray(runsData?.runs) ? runsData.runs : [];
        if (dbRuns.length > 0) {
          set((state) => {
            const byId = new Map<string, TaskRun>();
            for (const r of state.runs) byId.set(r.id, r);
            for (const dr of dbRuns) {
              const existing = byId.get(dr.id);
              const startedMs = Date.parse(dr.createdAt) || Date.now();
              const subCount = Array.isArray(dr.subTasks) ? dr.subTasks.length : 0;
              const hydratedStatus =
                dr.status === 'running' || dr.status === 'waiting_hitl'
                  ? dr.aggregatedSummary
                    ? 'completed'
                    : 'paused'
                  : dr.status || 'completed';
              const mapped: TaskRun = existing
                ? { ...existing, status: hydratedStatus || existing.status }
                : {
                    id: dr.id,
                    goal: dr.goal || '',
                    intent: subCount > 0 ? 'multi_task_web' : 'fast_qa',
                    intentReason: 'Loaded from local SQLite history.',
                    model: 'llama-3.3-70b' as TaskRun['model'],
                    spaceId: state.activeSpaceId,
                    status: hydratedStatus,
                    replayedSkillName: dr.replayedFromSkill || undefined,
                    createdAt: new Date(startedMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    startedAt: startedMs,
                    subTasks: Array.isArray(dr.subTasks)
                      ? dr.subTasks.map((s: any, idx: number) => ({
                          id: s.id,
                          title: s.title,
                          targetApp: (() => {
                            try {
                              return new URL(s.targetUrl).hostname.replace(/^www\./, '');
                            } catch {
                              return 'web';
                            }
                          })(),
                          targetUrl: s.targetUrl || 'https://www.google.com',
                          contextId: s.contextId || `ctx-${idx + 1}`,
                          spaceId: state.activeSpaceId,
                          stage: 1,
                          phase: s.phase || 'completed',
                          progress: s.progress ?? 100,
                          steps: Array.isArray(s.steps)
                            ? s.steps.map((st: any, sIdx: number) => ({
                                id: `${s.id}-step-${sIdx}`,
                                phase: st.phase || 'browser',
                                action: st.action || '',
                                detail: st.detail || '',
                                timestamp: st.created_at || '',
                              }))
                            : [],
                          currentAction: s.summary || 'Completed',
                          extractedSummary: s.summary || undefined,
                          startedAt: startedMs,
                        }))
                      : [],
                    aggregatedResult: dr.aggregatedSummary
                      ? {
                          summary: dr.aggregatedSummary,
                          bullets: [],
                          citations: [],
                          markdown: dr.aggregatedSummary,
                        }
                      : undefined,
                  };
              byId.set(dr.id, mapped);
            }
            const merged = Array.from(byId.values()).sort((a, b) => b.startedAt - a.startedAt);
            persistRuns(merged);
            return { runs: merged };
          });
        }
      }

      if (skillsRes?.ok) {
        const skillsData = await skillsRes.json();
        const dbSkills = Array.isArray(skillsData?.skills) ? skillsData.skills : [];
        if (dbSkills.length > 0) {
          set((state) => {
            const byId = new Map<string, SavedSkill>();
            for (const s of state.savedSkills) byId.set(s.id, s);
            for (const ds of dbSkills) {
              const firstUrl = ds.subTasks?.[0]?.targetUrl || 'https://www.google.com';
              let domain = 'web';
              try {
                domain = new URL(firstUrl).hostname.replace(/^www\./, '');
              } catch {
                // fallback
              }
              byId.set(ds.id, {
                id: ds.id,
                name: ds.name,
                domain,
                targetUrl: firstUrl,
                goalTemplate: ds.goal_pattern,
                stepsCount: Array.isArray(ds.subTasks) ? ds.subTasks.length : 1,
                estimatedTokensSaved: 1650,
                runCount: Number(ds.use_count || 0),
                createdAt: ds.created_at
                  ? new Date(ds.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '',
              });
            }
            const nextSkills = Array.from(byId.values());
            safeSetStorage(SKILLS_STORAGE_KEY, JSON.stringify(nextSkills));
            return { savedSkills: nextSkills };
          });
        }
      }
    } catch {
      // Backend offline; keep local state
    }
  },
}));

if (typeof window !== 'undefined') {
  setTimeout(() => {
    void useAgentStore.getState().hydrateFromBackend();
  }, 600);
}
