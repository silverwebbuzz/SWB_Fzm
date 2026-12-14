/* Idempotent per-tenant setup shared by the seed and the create-tenant script. Uses an unscoped client, so every write names its tenant. */
import { Prisma, PrismaClient } from '@prisma/client';
import { PERMISSION_CATALOG, SUPER_ADMIN_ROLE } from '../src/auth/permissions';
import { DIAL_CODES } from '../src/masters/dial-codes';
import { sampleItems, SYSTEM_MASTER_TYPES } from '../src/masters/system-types';
import { DEFAULT_CALENDAR } from '../src/tenants/calendar';
import { seedFormation } from './formation-seed';

/** Bump when starter roles gain permissions, so existing tenants receive them once. */
const SEED_VERSION = 5;

const ROLES: { code: string; name: string; group: string; parent?: string; description: string; permissions: string[] | 'ALL'; addedIn?: Record<number, string[]> }[] = [
  { code: SUPER_ADMIN_ROLE, name: 'Super Admin', group: 'System', description: 'Full access to everything, including roles', permissions: 'ALL' },
  {
    code: 'system_admin', name: 'System Administrator', group: 'System', parent: SUPER_ADMIN_ROLE,
    description: 'Manages staff accounts, roles, configuration and the audit log',
    permissions: ['dashboard.view', 'users.view', 'users.create', 'users.update', 'users.deactivate', 'users.assign_roles', 'roles.view', 'roles.manage', 'leaves.view', 'leaves.manage', 'audit.view'],
    addedIn: { 2: ['settings.manage', 'masters.view', 'masters.manage', 'templates.view', 'templates.manage', 'forms.view', 'forms.manage', 'processes.view', 'processes.manage', 'services.view', 'services.manage', 'requests.view', 'requests.create', 'requests.cancel', 'tasks.work', 'tasks.manage'], 3: ['risk.view', 'risk.manage'], 4: ['companies.view', 'customers.view', 'customers.manage', 'billing.view'], 5: ['requests.update'] },
  },
  {
    code: 'operations_lead', name: 'Operations Lead', group: 'Operations', parent: 'system_admin', description: 'Leads the back-office teams',
    permissions: ['dashboard.view', 'users.view', 'leaves.view', 'leaves.manage', 'audit.view'],
    addedIn: { 2: ['masters.view', 'templates.view', 'forms.view', 'processes.view', 'services.view', 'requests.view', 'requests.create', 'requests.cancel', 'tasks.work', 'tasks.manage'], 3: ['risk.view'], 4: ['companies.view', 'customers.view', 'billing.view'], 5: ['requests.update'] },
  },
  { code: 'licensing_officer', name: 'Licensing Officer', group: 'Licensing', parent: 'operations_lead', description: 'Name booking, application review, licence issue', permissions: ['dashboard.view'], addedIn: { 2: ['masters.view', 'requests.view', 'tasks.work'], 4: ['companies.view', 'customers.view'] } },
  { code: 'compliance_officer', name: 'Compliance Officer (CS0)', group: 'Compliance', parent: 'operations_lead', description: 'KYC, screening, risk and EDD checks', permissions: ['dashboard.view'], addedIn: { 2: ['masters.view', 'requests.view', 'tasks.work'], 3: ['risk.view', 'risk.manage'], 4: ['companies.view', 'customers.view'] } },
  { code: 'finance_officer', name: 'Finance Officer', group: 'Finance', parent: 'operations_lead', description: 'Payment review, refunds, ERP updates', permissions: ['dashboard.view'], addedIn: { 2: ['masters.view', 'requests.view', 'tasks.work'], 4: ['companies.view', 'billing.view'] } },
  { code: 'pro_officer', name: 'PRO Officer', group: 'Immigration', parent: 'operations_lead', description: 'Establishment cards, visas, government submissions', permissions: ['dashboard.view'], addedIn: { 2: ['masters.view', 'requests.view', 'tasks.work'], 4: ['companies.view'] } },
];

const QUEUES = [
  { code: 'licensing', name: 'Licensing', description: 'Application review and licence issue', roles: ['licensing_officer'] },
  { code: 'compliance', name: 'Compliance', description: 'KYC, screening and security approval', roles: ['compliance_officer'] },
  { code: 'finance', name: 'Finance', description: 'Payment review and refunds', roles: ['finance_officer'] },
  { code: 'pro', name: 'PRO & immigration', description: 'Government submissions', roles: ['pro_officer'] },
  { code: 'managers', name: 'Managers', description: 'Approvals by team leads', roles: ['operations_lead'] },
];

const TEMPLATES: { code: string; name: string; channel: 'DOCUMENT' | 'EMAIL' | 'WHATSAPP'; description: string; subject?: string; body: string }[] = [
  {
    code: 'request_received', name: 'Request received', channel: 'EMAIL', description: 'Sent when a request is submitted',
    subject: 'We received your request {{ request.number }}',
    body: 'Dear {{ applicant.name }},\n\nThank you. We received your {{ service.name }} request {{ request.number }} on {{ request.submittedAt | date }} and our team is reviewing it.\n\nKind regards,\n{{ tenant.name }}',
  },
  {
    code: 'information_requested', name: 'More information needed', channel: 'EMAIL', description: 'Sent when staff return a request to the applicant',
    subject: 'Action needed on {{ request.number }}',
    body: 'Dear {{ applicant.name }},\n\nWe need a little more information to continue with your {{ service.name }} request {{ request.number }}:\n\n{{ task.comment }}\n\nPlease update your request and submit it again.\n\nKind regards,\n{{ tenant.name }}',
  },
  {
    code: 'request_completed', name: 'Request completed', channel: 'EMAIL', description: 'Sent when a request is completed',
    subject: 'Your request {{ request.number }} is complete',
    body: 'Dear {{ applicant.name }},\n\nGood news: your {{ service.name }} request {{ request.number }} is complete. Your documents are attached to the request.\n\nKind regards,\n{{ tenant.name }}',
  },
  {
    code: 'request_rejected', name: 'Request rejected', channel: 'EMAIL', description: 'Sent when a request is rejected',
    subject: 'Update on your request {{ request.number }}',
    body: 'Dear {{ applicant.name }},\n\nWe are sorry, but we could not approve your {{ service.name }} request {{ request.number }}.\n\n{{ task.comment }}\n\nKind regards,\n{{ tenant.name }}',
  },
  {
    code: 'status_update', name: 'Status update', channel: 'WHATSAPP', description: 'Short status message',
    body: '{{ tenant.name }}: your request {{ request.number }} is now "{{ stage.customerLabel }}".',
  },
  {
    code: 'noc_letter', name: 'No objection certificate', channel: 'DOCUMENT', description: 'NOC letter issued at the end of the NOC service',
    body: `<p style="text-align:end">Date: {{ today | date }}<br>Ref: {{ request.number }}</p>
<p><strong>To: {{ data.addressedTo }}</strong></p>
<h2>No Objection Certificate</h2>
<p>This is to certify that <strong>{{ data.companyName }}</strong>, holder of licence number <strong>{{ data.licenceNumber }}</strong>, is registered with {{ tenant.name }}.</p>
<p>{{ tenant.name }} has no objection to the company's request for the purpose of: <strong>{{ data.purpose }}</strong> {{ data.purposeOther }}.</p>
<p>This certificate is issued at the company's request and carries no liability on the part of {{ tenant.name }}.</p>
<p style="margin-top:48px">Authorised signatory<br>{{ tenant.name }}</p>`,
  },
];

const EXAMPLE_FORM = {
  sections: [
    {
      key: 'company', title: 'Company',
      fields: [
        { key: 'companyName', type: 'text', label: 'Company name', labelAr: 'اسم الشركة', required: true, width: 'half' },
        { key: 'licenceNumber', type: 'text', label: 'Licence number', labelAr: 'رقم الرخصة', required: true, width: 'half', validation: { pattern: '[A-Z0-9-]{4,20}', patternMessage: '4-20 capital letters, digits or dashes' } },
      ],
    },
    {
      key: 'letter', title: 'Letter',
      fields: [
        { key: 'addressedTo', type: 'text', label: 'Addressed to', labelAr: 'موجهة إلى', required: true, help: 'Bank, embassy or authority the letter is for' },
        { key: 'purpose', type: 'select', label: 'Purpose', labelAr: 'الغرض', required: true, width: 'half', options: [{ value: 'bank', label: 'Bank account' }, { value: 'embassy', label: 'Embassy / visa' }, { value: 'other', label: 'Other' }] },
        { key: 'purposeOther', type: 'text', label: 'Describe the purpose', required: true, width: 'half', visibleIf: { field: 'purpose', equals: ['other'] } },
        { key: 'nationality', type: 'master', label: 'Signatory nationality', masterType: 'country', width: 'half' },
        { key: 'supportingDocument', type: 'file', label: 'Supporting document', help: 'PDF or image, up to 10 MB' },
      ],
    },
  ],
};

const EXAMPLE_PROCESS = {
  initialStage: 'review',
  stages: [
    {
      key: 'review', name: 'Review', customerLabel: 'Under review', type: 'WORK', next: 'approval', emails: ['request_received'], editableFields: ['addressedTo'],
      tasks: [{
        key: 'check', name: 'Check the request', queue: 'licensing', assignment: 'AUTO', slaHours: 8, instructions: 'Check the licence number against the company register and that the letter wording fits the purpose.',
        actions: [
          { key: 'ok', label: 'Request is in order', style: 'primary' },
          { key: 'more_info', label: 'Ask the applicant', returnToApplicant: true, requiresComment: true, email: 'information_requested' },
          { key: 'reject', label: 'Reject', to: 'rejected', requiresComment: true, style: 'danger', email: 'request_rejected' },
        ],
      }],
    },
    {
      key: 'approval', name: 'Manager approval', customerLabel: 'Under review', type: 'WORK',
      tasks: [{
        key: 'approve', name: 'Approve the letter', queue: 'managers', assignment: 'AUTO', slaHours: 4,
        actions: [
          { key: 'approve', label: 'Approve and issue', to: 'issued', style: 'primary' },
          { key: 'reject', label: 'Reject', to: 'rejected', requiresComment: true, style: 'danger', email: 'request_rejected' },
        ],
      }],
    },
    { key: 'issued', name: 'Issued', customerLabel: 'Completed', type: 'END', outcome: 'COMPLETED', documents: ['noc_letter'], emails: ['request_completed'], tasks: [] },
    { key: 'rejected', name: 'Rejected', customerLabel: 'Rejected', type: 'END', outcome: 'REJECTED', tasks: [] },
  ],
};

export interface TenantInput {
  id?: string;
  code: string;
  name: string;
  nameAr?: string;
  domains: string[];
  adminEmail: string;
  /** Also create the example NOC letter service (form, process, templates). */
  example?: boolean;
  /** Replace the domains of an existing tenant with `domains`. */
  syncDomains?: boolean;
}

/** Resolves "@type:code" placeholders in sample data to item ids. */
async function resolveRefs(prisma: PrismaClient, tenantId: string, attrs: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined) continue;
    if (typeof v === 'string' && v.startsWith('@')) {
      const [type, code] = v.slice(1).split(':');
      const ref = await prisma.masterItem.findFirst({ where: { tenantId, typeKey: type, code }, select: { id: true } });
      if (ref) out[k] = ref.id;
    } else out[k] = v;
  }
  return out as Prisma.InputJsonValue;
}

export async function setupTenant(prisma: PrismaClient, input: TenantInput) {
  for (const p of PERMISSION_CATALOG) {
    await prisma.permission.upsert({ where: { code: p.code }, update: { module: p.module, description: p.description }, create: p });
  }
  const allCodes = PERMISSION_CATALOG.map((p) => p.code);

  let tenant = await prisma.tenant.findUnique({ where: { code: input.code } });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: { id: input.id, code: input.code, name: input.name, nameAr: input.nameAr, domains: input.domains.map((d) => d.toLowerCase()), settings: { ...DEFAULT_CALENDAR, seedVersion: SEED_VERSION } },
    });
  }
  else if (input.syncDomains) {
    tenant = await prisma.tenant.update({ where: { id: tenant.id }, data: { domains: input.domains.map((d) => d.toLowerCase()) } });
  }
  const tenantId = tenant.id;
  const settings = (tenant.settings ?? {}) as Record<string, unknown>;
  const fromVersion = Number(settings.seedVersion ?? 1);

  // Roles. Existing roles keep admins' changes; they only receive permissions added in later seed versions, once.
  for (const r of ROLES) {
    const existing = await prisma.role.findFirst({ where: { tenantId, code: r.code } });
    const parent = r.parent ? await prisma.role.findFirst({ where: { tenantId, code: r.parent } }) : null;
    if (existing) {
      const grant = r.code === SUPER_ADMIN_ROLE ? allCodes : Object.entries(r.addedIn ?? {}).filter(([v]) => Number(v) > fromVersion).flatMap(([, codes]) => codes);
      if (grant.length) await prisma.rolePermission.createMany({ data: grant.map((c) => ({ roleId: existing.id, permissionCode: c })), skipDuplicates: true });
      continue;
    }
    const codes = r.permissions === 'ALL' ? allCodes : [...r.permissions, ...Object.values(r.addedIn ?? {}).flat()];
    await prisma.role.create({
      data: { tenantId, code: r.code, name: r.name, group: r.group, description: r.description, parentId: parent?.id, isSystem: r.code === SUPER_ADMIN_ROLE, permissions: { create: codes.map((c) => ({ permissionCode: c })) } },
    });
  }

  const email = input.adminEmail.toLowerCase();
  const superAdmin = await prisma.role.findFirstOrThrow({ where: { tenantId, code: SUPER_ADMIN_ROLE } });
  const admin = await prisma.staffUser.upsert({
    where: { tenantId_email: { tenantId, email } },
    update: {},
    create: { tenantId, email, firstName: 'System', lastName: 'Administrator', status: 'ACTIVE', designation: 'Platform administrator', performsTasks: false },
  });
  await prisma.userRole.upsert({ where: { userId_roleId: { userId: admin.id, roleId: superAdmin.id } }, update: {}, create: { userId: admin.id, roleId: superAdmin.id } });

  // Master types: built-in fields follow the code; starter rows only go into empty types.
  for (const t of SYSTEM_MASTER_TYPES) {
    const fields = t.fields as unknown as Prisma.InputJsonValue;
    await prisma.masterType.upsert({
      where: { tenantId_key: { tenantId, key: t.key } },
      update: { fields, isSystem: true, section: t.section },
      create: { tenantId, key: t.key, name: t.name, nameAr: t.nameAr, description: t.description, fields, isSystem: true, section: t.section },
    });
  }
  const samples = sampleItems();
  for (const t of SYSTEM_MASTER_TYPES) {
    if (await prisma.masterItem.count({ where: { tenantId, typeKey: t.key } })) continue;
    let i = 0;
    for (const item of samples[t.key] ?? []) {
      await prisma.masterItem.create({ data: { tenantId, typeKey: t.key, code: item.code, name: item.name, nameAr: item.nameAr, attributes: await resolveRefs(prisma, tenantId, item.attributes), sortOrder: i++ } });
    }
  }

  // Countries added before dial codes existed: fill the code where it is still empty (an admin's own value is kept).
  for (const c of await prisma.masterItem.findMany({ where: { tenantId, typeKey: 'country' }, select: { id: true, code: true, attributes: true } })) {
    const attrs = (c.attributes ?? {}) as Record<string, unknown>;
    const dial = c.code ? DIAL_CODES[c.code] : undefined;
    if (dial && !attrs.dialCode) await prisma.masterItem.update({ where: { id: c.id }, data: { attributes: { ...attrs, dialCode: dial } as Prisma.InputJsonValue } });
  }

  // A sample document group (not linked to a service).
  if (!(await prisma.documentGroup.findFirst({ where: { tenantId } }))) {
    const docs = await prisma.masterItem.findMany({ where: { tenantId, typeKey: 'document_type', code: { in: ['PASSPORT', 'PHOTO', 'PROOF_ADDRESS', 'CV'] } } });
    const by = (c: string) => docs.find((d) => d.code === c);
    const items = [['PASSPORT', true], ['PHOTO', true], ['PROOF_ADDRESS', true], ['CV', false]].filter(([c]) => by(c as string)).map(([c, required]) => ({ documentTypeId: by(c as string)!.id, required }));
    await prisma.documentGroup.create({ data: { tenantId, code: 'individual_kyc', name: 'Individual KYC (sample)', nameAr: 'مستندات اعرف عميلك للأفراد', description: 'Identity documents for shareholders, managers and directors', items } });
  }

  // Queues for the starter teams.
  for (const q of QUEUES) {
    if (await prisma.queue.findFirst({ where: { tenantId, code: q.code } })) continue;
    const roles = await prisma.role.findMany({ where: { tenantId, code: { in: q.roles } }, select: { id: true } });
    await prisma.queue.create({ data: { tenantId, code: q.code, name: q.name, description: q.description, roleIds: roles.map((r) => r.id) } });
  }

  // Sample templates.
  for (const t of TEMPLATES) {
    if (await prisma.template.findFirst({ where: { tenantId, code: t.code } })) continue;
    await prisma.template.create({ data: { tenantId, code: t.code, name: t.name, channel: t.channel, description: t.description, subject: t.subject, body: t.body } });
  }

  if (input.example !== false && !(await prisma.service.findFirst({ where: { tenantId, code: 'noc_letter' } }))) {
    const form = await prisma.form.create({
      data: { tenantId, code: 'noc_letter_form', name: 'NOC letter request', description: 'Example form', versions: { create: { tenantId, version: 1, status: 'PUBLISHED', publishedAt: new Date(), schema: EXAMPLE_FORM } } },
    });
    const process = await prisma.process.create({
      data: { tenantId, code: 'noc_letter_process', name: 'NOC letter', description: 'Example: review, manager approval, issue the letter', versions: { create: { tenantId, version: 1, status: 'PUBLISHED', publishedAt: new Date(), definition: EXAMPLE_PROCESS } } },
    });
    await prisma.service.create({
      data: { tenantId, code: 'noc_letter', name: 'NOC letter (example)', nameAr: 'شهادة عدم ممانعة', category: 'CORPORATE', description: 'Example service built from configuration: a form, two review stages and a generated letter.', formId: form.id, processId: process.id, active: true },
    });
  }

  // Phase 3: company formation (templates, the Company new process, the service and its initial process).
  await seedFormation(prisma, tenantId);

  if (fromVersion < SEED_VERSION) {
    const fresh = ((await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } })).settings ?? {}) as Record<string, unknown>;
    await prisma.tenant.update({ where: { id: tenantId }, data: { settings: { ...DEFAULT_CALENDAR, ...fresh, seedVersion: SEED_VERSION } } });
  }
  return { tenant, admin };
}
