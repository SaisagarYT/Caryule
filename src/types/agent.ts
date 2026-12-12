import type { AgentModel } from './index';

export type IntentRoute = 'fast_qa' | 'navigate' | 'multi_task_web';

export type TaskPhase =
  | 'planner'
  | 'browser'
  | 'critique'
  | 'recovery'
  | 'waiting_hitl'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type TaskRunStatus =
  | 'planning'
  | 'running'
  | 'paused'
  | 'waiting_hitl'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TaskStep {
  id: string;
  phase: 'planner' | 'browser' | 'critique' | 'recovery';
  action: string;
  toolName: string;
  mmid?: string;
  url?: string;
  detail: string;
  status: 'running' | 'verified' | 'recovered' | 'blocked' | 'failed';
  durationMs: number;
  timestamp: string;
}

export interface SubTask {
  id: string;
  title: string;
  targetApp: string;
  targetUrl: string;
  contextId: string;
  spaceId: string;
  stage?: number;
  dependsOn?: string[];
  handoffFrom?: string[];
  phase: TaskPhase;
  progress: number;
  steps: TaskStep[];
  currentAction: string;
  startedAt: number;
  finishedAt?: number;
  sequentialEstimateMs: number;
  extractedSummary?: string;
  extractedFields?: Record<string, string>;
  citations?: Array<{ label: string; url: string }>;
  error?: string;
}

export type HITLKind = 'sensitive_action' | 'obstacle' | 'url_policy';
export type HITLRiskLevel = 'medium' | 'high' | 'critical';
export type HITLResolution = 'approve' | 'manual' | 'reject';

export interface HITLRequest {
  id: string;
  runId: string;
  subTaskId: string;
  kind: HITLKind;
  risk: HITLRiskLevel;
  title: string;
  description: string;
  targetUrl: string;
  domain: string;
  policyStatus: 'verified' | 'sensitive' | 'blocked';
  actionPreview?: {
    tool: string;
    mmid?: string;
    selector?: string;
    payloadSummary?: string;
  };
  obstacleType?: 'captcha' | '2fa' | 'login' | 'popup';
  createdAt: string;
}

export interface ObstacleAlert {
  id: string;
  runId: string;
  subTaskId: string;
  obstacleType: 'captcha' | '2fa' | 'login' | 'popup';
  domain: string;
  message: string;
  createdAt: string;
}

export interface AggregatedTable {
  columns: string[];
  rows: string[][];
}

export interface AggregatedResult {
  summary: string;
  bullets: string[];
  table?: AggregatedTable;
  citations: Array<{ label: string; url: string }>;
  markdown: string;
}

export interface BenchmarkMetrics {
  concurrentDurationMs: number;
  sequentialEstimateMs: number;
  timeSavedMs: number;
  speedupPercent: number;
  totalSteps: number;
  recoveredSteps: number;
  tokenBudgetUsed: number;
  tokenBudgetLimit: number;
}

export type ExecutionTopology = 'separate' | 'parallel' | 'coordinated';

export interface TaskRun {
  id: string;
  goal: string;
  customTitle?: string;
  pinned?: boolean;
  intent: IntentRoute;
  intentReason: string;
  topology?: ExecutionTopology;
  model: AgentModel;
  spaceId: string;
  status: TaskRunStatus;
  subTasks: SubTask[];
  aggregatedResult?: AggregatedResult;
  metrics?: BenchmarkMetrics;
  createdAt: string;
  startedAt: number;
  finishedAt?: number;
}

export interface WorkspaceSpace {
  id: string;
  name: string;
  partition: string;
  description: string;
  activeAccounts: string[];
}

export interface KnowledgeItem {
  id: string;
  title: string;
  sourceUrl: string;
  summary: string;
  tags: string[];
  savedAt: string;
  runId?: string;
}

export interface SecurityPolicySettings {
  ssrfGuard: boolean;
  hitlMode: 'always_mutations' | 'payments_and_submits' | 'minimal';
  infisicalConnected: boolean;
  allowLoopbackDev: boolean;
}

export type ExecutionMode = 'simulation' | 'live';

export interface AgentTargetElement {
  mmid: string;
  tag: string;
  selector: string;
  label: string;
  url: string;
}

export interface TabChatSource {
  id: string;
  title: string;
  url?: string;
  favicon?: string;
  domain?: string;
}

export interface TabChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  runId?: string;
  targetLabel?: string;
  thoughtTime?: string;
  thoughtDetails?: string;
  sources?: TabChatSource[];
  timestamp?: string;
}

export interface OrchestrationSiteSpec {
  id: string;
  siteLabel: string;
  targetUrl: string;
  taskPrompt: string;
  stage: number;
  spaceId: string;
}

export interface TabChatThread {
  tabId: string;
  contextName: string;
  isCustomContext: boolean;
  activeRunId: string | null;
  messages: TabChatMessage[];
  updatedAt: string;
}
