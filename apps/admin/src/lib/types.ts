export type StaffStatus = 'INVITED' | 'ACTIVE' | 'INACTIVE';
export type Availability = 'AVAILABLE' | 'AWAY';
export type LeaveType = 'ANNUAL' | 'SICK' | 'PUBLIC_DUTY' | 'OTHER';

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Me {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  locale: string;
  availability: Availability;
  avatarFileId: string | null;
  roles: { id: string; code: string; name: string }[];
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface RoleRef {
  id: string;
  code: string;
  name: string;
  group: string;
}

export interface StaffUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  designation: string | null;
  status: StaffStatus;
  availability: Availability;
  performsTasks: boolean;
  locale: string;
  avatarFileId: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  roles: RoleRef[];
  onLeaveToday: boolean;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string | null;
  group: string;
  parentId: string | null;
  parent: { id: string; name: string } | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  users?: { id: string; firstName: string; lastName: string; email: string; status: StaffStatus }[];
}

export interface PermissionModule {
  module: string;
  permissions: { code: string; description: string }[];
}

export interface Leave {
  id: string;
  userId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  note: string | null;
  user: { id: string; firstName: string; lastName: string; email: string };
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  requestId: string | null;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface DashboardSummary {
  staff: { active: number; invited: number; inactive: number };
  onLeaveToday: { id: string; name: string; type: LeaveType }[];
  roles: number;
  auditToday: number;
  recentActivity: { id: string; at: string; action: string; summary: string; actorEmail: string | null }[];
  work: WorkSummary;
}

// ---------------------------------------------------------------- Phase 2: configuration core

export interface Tenant {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  domains: string[];
  timezone: string;
  workdays: number[];
  dayStart: string;
  dayEnd: string;
  mailFromName?: string;
  mailReplyTo?: string;
  documentHeader?: string;
  documentFooter?: string;
}

export type MasterFieldType = 'text' | 'textarea' | 'number' | 'money' | 'boolean' | 'date' | 'select' | 'reference';
export interface Option { value: string; label: string; labelAr?: string }

export interface MasterField {
  key: string;
  label: string;
  labelAr?: string;
  type: MasterFieldType;
  required?: boolean;
  options?: Option[];
  refType?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  inList?: boolean;
}

export interface MasterType {
  id: string;
  key: string;
  name: string;
  nameAr: string | null;
  description: string | null;
  fields: MasterField[];
  isSystem: boolean;
  section: MasterSection;
  itemCount?: number;
}

export const MASTER_SECTIONS = ['ACTIVITY', 'GENERAL', 'PEOPLE', 'DOCUMENTS', 'NOTES', 'CMS', 'BANKING', 'OTHER'] as const;
export type MasterSection = (typeof MASTER_SECTIONS)[number];

export interface MasterItem {
  id: string;
  typeKey: string;
  code: string;
  name: string;
  nameAr: string | null;
  attributes: Record<string, unknown>;
  labels: Record<string, string>;
  active: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface MasterOption { id: string; code: string; name: string; nameAr: string | null }

export type TemplateChannel = 'DOCUMENT' | 'EMAIL' | 'WHATSAPP';
export interface Template {
  id: string;
  code: string;
  name: string;
  channel: TemplateChannel;
  description: string | null;
  subject: string | null;
  subjectAr: string | null;
  body: string;
  bodyAr: string | null;
  version: number;
  active: boolean;
  updatedAt: string;
}

export type DefinitionStatus = 'DRAFT' | 'PUBLISHED' | 'RETIRED';

export type FormFieldType = 'text' | 'textarea' | 'number' | 'email' | 'phone' | 'date' | 'select' | 'multiselect' | 'radio' | 'checkbox' | 'file' | 'master' | 'info';
export interface FormField {
  key: string;
  type: FormFieldType;
  label: string;
  labelAr?: string;
  help?: string;
  helpAr?: string;
  placeholder?: string;
  required?: boolean;
  width?: 'full' | 'half';
  options?: Option[];
  masterType?: string;
  multiple?: boolean;
  accept?: FileAccept;
  validation?: { min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string; patternMessage?: string; minDate?: string; maxDate?: string };
  visibleIf?: { field: string; equals: (string | number | boolean)[] };
}
export interface FormSection { key: string; title: string; titleAr?: string; description?: string; fields: FormField[] }
export interface FormSchema { sections: FormSection[] }

export interface VersionRow<T> {
  id: string;
  version: number;
  status: DefinitionStatus;
  publishedAt: string | null;
  updatedAt: string;
  schema?: T;
  definition?: T;
}

export interface FormSummary { id: string; code: string; name: string; description: string | null; published: number | null; hasDraft: boolean; serviceCount: number; updatedAt: string }
export interface FormDetail { id: string; code: string; name: string; description: string | null; versions: (VersionRow<FormSchema> & { schema: FormSchema })[]; services: { id: string; name: string; active: boolean }[] }

export interface StageAction { key: string; label: string; labelAr?: string; to?: string; returnToApplicant?: boolean; requiresComment?: boolean; style?: 'primary' | 'default' | 'danger'; email?: string }
export interface TaskTemplate { key: string; name: string; nameAr?: string; queue: string; assignment: 'AUTO' | 'MANUAL'; slaHours?: number; instructions?: string; actions: StageAction[] }
export interface Stage {
  key: string;
  name: string;
  nameAr?: string;
  customerLabel?: string;
  type: 'WORK' | 'END';
  outcome?: 'COMPLETED' | 'REJECTED' | 'CANCELLED';
  tasks: TaskTemplate[];
  next?: string;
  editableFields?: string[];
  hiddenFields?: string[];
  documents?: string[];
  emails?: string[];
  whatsapp?: string[];
}
export interface ProcessDefinition { initialStage: string; stages: Stage[] }
export interface DefinitionReport { valid: boolean; errors: string[]; warnings: string[] }

export interface ProcessSummary { id: string; code: string; name: string; description: string | null; published: number | null; hasDraft: boolean; serviceCount: number; stageCount: number; updatedAt: string }
export interface ProcessDetail { id: string; code: string; name: string; description: string | null; versions: (VersionRow<ProcessDefinition> & { definition: ProcessDefinition })[]; services: { id: string; name: string; active: boolean }[] }

export interface Queue { id: string; code: string; name: string; description: string | null; roleIds: string[]; roles: { id: string; name: string }[]; memberCount: number; openTasks: number }

export type ServiceCategory = 'CORPORATE' | 'EMPLOYEE' | 'MPLUS' | 'FACILITY';
export interface Service {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  description: string | null;
  category: ServiceCategory;
  formId: string | null;
  processId: string | null;
  documentGroupId: string | null;
  form: { id: string; name: string } | null;
  process: { id: string; name: string } | null;
  documentGroup?: { id: string; name: string } | null;
  active: boolean;
  sortOrder: number;
  requestCount?: number;
}
export interface Readiness { ready: boolean; checks: { label: string; ok: boolean; detail?: string; blocking: boolean }[] }

export type RequestStatus = 'DRAFT' | 'IN_PROGRESS' | 'NEED_MORE_INFO' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
export type TaskStatus = 'OPEN' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';

export interface RequestRow {
  id: string;
  number: string;
  status: RequestStatus;
  stageKey: string | null;
  stageName: string | null;
  applicantName: string;
  applicantEmail: string | null;
  submittedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  service: { id: string; name: string; category: ServiceCategory };
  assignees: string[];
  overdue: boolean;
}

export interface TaskAction { key: string; label: string; style: 'primary' | 'default' | 'danger'; requiresComment: boolean; returnToApplicant: boolean; to: string | null }

export interface RequestTask {
  id: string;
  stageKey: string;
  stageName: string;
  name: string;
  status: TaskStatus;
  queueId: string | null;
  queue: { id: string; name: string } | null;
  assigneeId: string | null;
  assignee: { id: string; firstName: string; lastName: string } | null;
  dueAt: string | null;
  breachedAt: string | null;
  outcome: string | null;
  comment: string | null;
  completedAt: string | null;
  completedBy: { id: string; firstName: string; lastName: string } | null;
  createdAt: string;
  instructions: string | null;
  actions: TaskAction[];
}

export interface RequestDetail {
  id: string;
  number: string;
  status: RequestStatus;
  stageKey: string | null;
  data: Record<string, unknown>;
  returnedFields: string[];
  applicantName: string;
  applicantEmail: string | null;
  createdById: string | null;
  submittedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  service: { id: string; code: string; name: string; category: ServiceCategory; active: boolean };
  form: { id: string | null; name: string | null; versionId: string | null; version: number | null; schema: FormSchema } | null;
  checklist: ChecklistItem[];
  process: { id: string; name: string; versionId: string; version: number; stages: { key: string; name: string; type: 'WORK' | 'END'; outcome: string | null; customerLabel: string | null }[] };
  stage: { key: string; name: string; type: 'WORK' | 'END'; customerLabel: string | null; hiddenFields: string[]; editableFields: string[] } | null;
  tasks: RequestTask[];
  documents: { id: string; name: string; fileId: string; templateCode: string; templateVersion: number; stageKey: string | null; createdAt: string }[];
  myTaskId: string | null;
  can: { editDraft: boolean; resubmit: boolean; cancel: boolean; deleteDraft: boolean; claim: string[]; reassign: boolean };
}

export interface RequestEvent { id: string; at: string; type: string; summary: string; actorName: string | null; public: boolean; data: unknown }

export interface TaskRow {
  id: string;
  name: string;
  status: TaskStatus;
  dueAt: string | null;
  breachedAt: string | null;
  createdAt: string;
  completedAt: string | null;
  outcome: string | null;
  request: { id: string; number: string; applicantName: string; status: RequestStatus; service: { id: string; name: string } };
  queue: { id: string; name: string } | null;
  assignee: { id: string; firstName: string; lastName: string } | null;
}

export interface TaskCounts { mine: number; team: number; unassigned: number; onHold: number; overdue: number }

export interface WorkSummary {
  requests: { inProgress: number; needMoreInfo: number; completed: number; drafts: number };
  tasks: { open: number; unassigned: number; overdue: number; onHold: number };
}

// ---------------------------------------------------------------- Screenshot gaps: documents, records, risk

export type FileAccept = 'PDF' | 'IMAGE' | 'PDF_IMAGE';
export interface ChecklistItem { key: string; documentTypeId: string; code: string; name: string; nameAr?: string; required: boolean; help?: string; accept?: FileAccept; hasExpiry?: boolean }

export interface DocumentGroupItem {
  documentTypeId: string;
  required: boolean;
  note?: string;
  documentType?: { id: string; code: string; name: string; nameAr: string | null; active: boolean; attributes: Record<string, unknown> } | null;
}
export interface DocumentGroup {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  description: string | null;
  items: DocumentGroupItem[];
  itemCount?: number;
  services: { id: string; name: string; active?: boolean }[];
  updatedAt: string;
}

export type RecordEntity = 'COMPANY' | 'EMPLOYEE';
export interface CustomFieldSet { entity: RecordEntity; fields: MasterField[]; groupUpdate: string[]; updatedAt: string | null }

export interface InitialProcess { key: string; label: string; phase: number; service: { id: string; name: string; active: boolean } | null }

export type RiskSubject = 'COMPANY' | 'VISA';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskAction = 'STANDARD' | 'EDD' | 'SECURITY_APPROVAL' | 'REJECT';
export interface RiskCategory { key: RiskLevel; label: string; labelAr?: string; upTo: number; action: RiskAction; reviewMonths: number }
export interface RiskConfig {
  levelPoints: Record<RiskLevel, number>;
  unrated: 'IGNORE' | RiskLevel;
  factors: { key: string; weight: number; enabled: boolean }[];
  categories: RiskCategory[];
  highFactorForcesTop: boolean;
  screening: { matchThreshold: number; autoClearBelow: number; ongoing: boolean; rescreenMonths: number };
}
export interface RiskSettings { subject: RiskSubject; config: RiskConfig; factors: { key: string; label: string; source: string }[]; isDefault: boolean; updatedAt: string | null }
export interface RiskResult { score: number; category: RiskCategory; forced: boolean; breakdown: { factor: string; level: RiskLevel | null; points: number | null; weight: number; counted: boolean }[] }

export interface WorkOverview {
  counts: TaskCounts | null;
  openTasks: TaskRow[];
  activity: { id: string; at: string; type: string; summary: string; actorName: string | null; request: { id: string; number: string; applicantName: string } }[];
}
