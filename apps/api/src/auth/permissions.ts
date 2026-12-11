/**
 * Permission catalogue. Code is the source of truth; the seed syncs this list into the
 * Permission table so roles can be built in the admin. Add codes here as modules arrive.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  USERS_VIEW: 'users.view',
  USERS_CREATE: 'users.create',
  USERS_UPDATE: 'users.update',
  USERS_DEACTIVATE: 'users.deactivate',
  USERS_ASSIGN_ROLES: 'users.assign_roles',
  ROLES_VIEW: 'roles.view',
  ROLES_MANAGE: 'roles.manage',
  LEAVES_VIEW: 'leaves.view',
  LEAVES_MANAGE: 'leaves.manage',
  AUDIT_VIEW: 'audit.view',
  FILES_VIEW_ALL: 'files.view_all',
  SETTINGS_MANAGE: 'settings.manage',
  MASTERS_VIEW: 'masters.view',
  MASTERS_MANAGE: 'masters.manage',
  TEMPLATES_VIEW: 'templates.view',
  TEMPLATES_MANAGE: 'templates.manage',
  FORMS_VIEW: 'forms.view',
  FORMS_MANAGE: 'forms.manage',
  PROCESSES_VIEW: 'processes.view',
  PROCESSES_MANAGE: 'processes.manage',
  SERVICES_VIEW: 'services.view',
  SERVICES_MANAGE: 'services.manage',
  REQUESTS_VIEW: 'requests.view',
  REQUESTS_CREATE: 'requests.create',
  REQUESTS_CANCEL: 'requests.cancel',
  TASKS_WORK: 'tasks.work',
  TASKS_MANAGE: 'tasks.manage',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_CATALOG: { code: PermissionCode; module: string; description: string }[] = [
  { code: 'dashboard.view', module: 'Dashboard', description: 'See the back-office dashboard' },
  { code: 'users.view', module: 'Staff users', description: 'See staff users and their details' },
  { code: 'users.create', module: 'Staff users', description: 'Invite new staff users' },
  { code: 'users.update', module: 'Staff users', description: 'Edit staff details, resend invites, reset passwords' },
  { code: 'users.deactivate', module: 'Staff users', description: 'Deactivate and reactivate staff users' },
  { code: 'users.assign_roles', module: 'Staff users', description: 'Assign roles to staff users' },
  { code: 'roles.view', module: 'Roles', description: 'See roles and their permissions' },
  { code: 'roles.manage', module: 'Roles', description: 'Create, edit and delete roles' },
  { code: 'leaves.view', module: 'Leaves', description: 'See staff leave' },
  { code: 'leaves.manage', module: 'Leaves', description: 'Add and remove staff leave' },
  { code: 'audit.view', module: 'Audit log', description: 'See the audit log' },
  { code: 'files.view_all', module: 'Files', description: 'Download files uploaded by anyone' },
  { code: 'settings.manage', module: 'Organisation', description: 'Change the organisation name and working calendar' },
  { code: 'masters.view', module: 'Masters', description: 'See master data (activities, countries, holidays …)' },
  { code: 'masters.manage', module: 'Masters', description: 'Add, edit, import and retire master data, and create custom master types' },
  { code: 'templates.view', module: 'Templates', description: 'See document, email and WhatsApp templates' },
  { code: 'templates.manage', module: 'Templates', description: 'Create and edit templates' },
  { code: 'forms.view', module: 'Forms', description: 'See forms' },
  { code: 'forms.manage', module: 'Forms', description: 'Build, edit and publish forms' },
  { code: 'processes.view', module: 'Processes', description: 'See processes and queues' },
  { code: 'processes.manage', module: 'Processes', description: 'Build, edit and publish processes; manage queues' },
  { code: 'services.view', module: 'Services', description: 'See the service catalogue' },
  { code: 'services.manage', module: 'Services', description: 'Create and edit services' },
  { code: 'requests.view', module: 'Requests', description: 'See all requests and their history' },
  { code: 'requests.create', module: 'Requests', description: 'Start requests (test runs and on behalf of a customer) and answer information requests' },
  { code: 'requests.cancel', module: 'Requests', description: 'Cancel requests' },
  { code: 'tasks.work', module: 'Tasks', description: 'Work on tasks: see own and queue tasks, claim, complete, return for information' },
  { code: 'tasks.manage', module: 'Tasks', description: 'See every queue and reassign any task' },
];

export const SUPER_ADMIN_ROLE = 'super_admin';
