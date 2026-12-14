import {
  Ban, BarChart3, Boxes, Building2, Contact, Gavel, Receipt, CalendarOff, Database, FileText, FolderCheck, FormInput, Inbox, LayoutDashboard, ListTodo, Route, Rows3, ScrollText, Settings, ShieldAlert, ShieldCheck, TableProperties, Users, Workflow,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  key: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
  /** Shown when the user holds any of these (instead of `permission`). */
  anyOf?: string[];
  /** Later phases: shown greyed out so staff can see what is coming. */
  soon?: boolean;
}

export interface NavSection {
  key: string;
  items: NavItem[];
}

export const NAV: NavSection[] = [
  { key: 'overview', items: [{ key: 'dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }] },
  {
    key: 'work',
    items: [
      { key: 'tasks', href: '/tasks', icon: ListTodo, permission: 'tasks.work' },
      { key: 'requests', href: '/requests', icon: Inbox, anyOf: ['requests.view', 'requests.create'] },
      { key: 'cancellations', href: '/cancellations', icon: Ban, permission: 'requests.cancel' },
      { key: 'companies', href: '/companies', icon: Building2, permission: 'companies.view' },
      { key: 'customers', href: '/customers', icon: Contact, permission: 'customers.view' },
      { key: 'invoices', href: '/invoices', icon: Receipt, permission: 'billing.view' },
    ],
  },
  {
    key: 'people',
    items: [
      { key: 'users', href: '/users', icon: Users, permission: 'users.view' },
      { key: 'roles', href: '/roles', icon: ShieldCheck, permission: 'roles.view' },
      { key: 'leaves', href: '/leaves', icon: CalendarOff, permission: 'leaves.view' },
    ],
  },
  {
    key: 'configuration',
    items: [
      { key: 'services', href: '/services', icon: Boxes, permission: 'services.view' },
      { key: 'initialProcesses', href: '/initial-processes', icon: Route, permission: 'services.view' },
      { key: 'processes', href: '/processes', icon: Workflow, permission: 'processes.view' },
      { key: 'queues', href: '/queues', icon: Rows3, permission: 'processes.view' },
      { key: 'forms', href: '/forms', icon: FormInput, permission: 'forms.view' },
      { key: 'documentGroups', href: '/document-groups', icon: FolderCheck, permission: 'services.view' },
      { key: 'masters', href: '/masters', icon: Database, permission: 'masters.view' },
      { key: 'recordFields', href: '/record-fields', icon: TableProperties, permission: 'masters.view' },
      { key: 'templates', href: '/templates', icon: FileText, permission: 'templates.view' },
      { key: 'rules', href: '/rules', icon: Gavel, permission: 'settings.manage' },
      { key: 'settings', href: '/settings', icon: Settings, permission: 'settings.manage' },
    ],
  },
  {
    key: 'compliance',
    items: [{ key: 'risk', href: '/risk', icon: ShieldAlert, permission: 'risk.view' }],
  },
  {
    key: 'oversight',
    items: [
      { key: 'audit', href: '/audit', icon: ScrollText, permission: 'audit.view' },
      { key: 'reports', href: '/reports', icon: BarChart3, soon: true },
    ],
  },
];

/** Whether a nav item is visible for a permission check function. */
export function navVisible(item: NavItem, can: (...p: string[]) => boolean) {
  if (item.soon) return true;
  if (item.anyOf) return item.anyOf.some((p) => can(p));
  return !item.permission || can(item.permission);
}
