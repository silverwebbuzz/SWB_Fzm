/* Starter configuration for company formation (Phase 3): document templates, the "Company new" process and the service. */
import { Prisma, PrismaClient } from '@prisma/client';

const VERIFY = `<div style="display:flex;gap:14px;align-items:center;margin-top:28px;border-top:1px solid #000;padding-top:12px">{{ blocks.qr }}<div style="font-size:8.5pt">Check this document is genuine:<br><strong>{{ document.verifyUrl }}</strong><br>Verification code: <strong>{{ document.code }}</strong></div></div>`;

const DOCS: { code: string; name: string; description: string; body: string }[] = [
  {
    code: 'licence', name: 'Commercial licence', description: 'The company’s licence, issued when the company is activated',
    body: `<h1 style="text-align:center;letter-spacing:.12em;text-transform:uppercase;margin-bottom:4px">Licence</h1>
<p style="text-align:center;margin-top:0">{{ company.licenceType }}</p>
<table>
<tr><th style="width:35%">Licence number</th><td><strong>{{ company.licenceNumber }}</strong></td></tr>
<tr><th>Company name</th><td><strong>{{ company.name }}</strong> {{ company.nameAr }}</td></tr>
<tr><th>Legal form</th><td>{{ company.legalForm }}</td></tr>
<tr><th>Issue date</th><td>{{ company.issueDate | date }}</td></tr>
<tr><th>Expiry date</th><td>{{ company.expiryDate | date }}</td></tr>
<tr><th>Manager</th><td>{{ company.manager }}</td></tr>
<tr><th>Office</th><td>{{ company.officeType }}</td></tr>
</table>
<h3 style="margin-top:20px">Licensed activities</h3>
{{ blocks.activities }}
<p style="margin-top:20px;font-size:9pt">This licence is issued by {{ tenant.name }} and must be renewed before its expiry date. The company may carry out only the activities listed above.</p>
${VERIFY}`,
  },
  {
    code: 'certificate_of_formation', name: 'Certificate of Formation', description: 'Certificate that the company was incorporated',
    body: `<h1 style="text-align:center;letter-spacing:.1em;text-transform:uppercase">Certificate of Formation</h1>
<p style="text-align:center">{{ tenant.name }} certifies that</p>
<p style="text-align:center;font-size:18pt;font-weight:700;margin:16px 0">{{ company.name }}</p>
<p style="text-align:center">was incorporated as a <strong>{{ company.legalForm }}</strong> on <strong>{{ company.issueDate | date }}</strong>,<br>with licence number <strong>{{ company.licenceNumber }}</strong>.</p>
<p style="margin-top:40px">Registrar<br>{{ tenant.name }}</p>
${VERIFY}`,
  },
  {
    code: 'moa', name: 'Memorandum of Association', description: 'The company’s memorandum of association',
    body: `<h1 style="text-align:center">Memorandum of Association</h1>
<p style="text-align:center"><strong>{{ company.name }}</strong> · {{ company.legalForm }}</p>
<h3>1. Name</h3><p>The name of the company is <strong>{{ company.name }}</strong>.</p>
<h3>2. Registered office</h3><p>The registered office of the company is within {{ tenant.name }}. {{ company.address }}</p>
<h3>3. Objects</h3><p>The company is established to carry out the following activities, as licensed:</p>{{ blocks.activities }}
<h3>4. Share capital</h3><p>The share capital is {{ company.shareCapital | money }}, divided into {{ company.shareCount }} shares of AED {{ company.shareValue }} each, fully subscribed as follows:</p>{{ blocks.shareholders }}
<h3>5. Management</h3><p>The company is managed by its manager and directors:</p>{{ blocks.officers }}
<h3>6. Liability</h3><p>The liability of each shareholder is limited to the amount unpaid, if any, on the shares they hold.</p>
<h3>7. Governing rules</h3><p>The company is governed by the companies regulations of {{ tenant.name }} in force from time to time.</p>
<p style="margin-top:30px">Signed by the shareholders: {{ company.shareholders }}</p>
${VERIFY}`,
  },
  {
    code: 'share_register', name: 'Share register', description: 'Register of shareholders and beneficial owners',
    body: `<h1>Register of shareholders</h1>
<p><strong>{{ company.name }}</strong> · Licence {{ company.licenceNumber }} · as at {{ today | date }}</p>
<p>Share capital {{ company.shareCapital | money }} · {{ company.shareCount }} shares of AED {{ company.shareValue }}</p>
{{ blocks.shareholders }}
<h2 style="margin-top:24px">Register of beneficial owners</h2>
{{ blocks.ubos }}
${VERIFY}`,
  },
  {
    code: 'lease_agreement', name: 'Lease agreement', description: 'Lease for the office facility in the package',
    body: `<h1>Lease agreement</h1>
<p>This agreement is made on {{ company.issueDate | date }} between <strong>{{ tenant.name }}</strong> (the landlord) and <strong>{{ company.name }}</strong>, licence {{ company.licenceNumber }} (the tenant).</p>
<table>
<tr><th style="width:35%">Premises</th><td>{{ company.officeType }} under the {{ company.package }} package</td></tr>
<tr><th>Term</th><td>{{ company.issueDate | date }} to {{ company.expiryDate | date }}</td></tr>
<tr><th>Use</th><td>The licensed activities of the tenant only</td></tr>
</table>
<p>The lease runs with the licence: it ends when the licence expires or is cancelled, and is renewed with it. The rent is included in the licence package fee.</p>
<p style="margin-top:40px">For the landlord: {{ tenant.name }}<br>For the tenant: {{ company.manager }}, manager</p>
${VERIFY}`,
  },
  {
    code: 'invoice', name: 'Tax invoice', description: 'Invoice issued at checkout (billing)',
    body: `<h1>Tax invoice</h1>
<table>
<tr><th style="width:35%">Invoice number</th><td><strong>{{ invoice.number }}</strong></td></tr>
<tr><th>Date</th><td>{{ invoice.issuedAt | date }}</td></tr>
<tr><th>Billed to</th><td>{{ customer.name }} · {{ customer.email }}</td></tr>
<tr><th>Supplier TRN</th><td>{{ billing.trn }}</td></tr>
</table>
<h3 style="margin-top:18px">Details</h3>
{{ blocks.lines }}
<table style="margin-top:12px;width:55%;margin-inline-start:auto">
<tr><th>Subtotal</th><td style="text-align:end">{{ invoice.subtotal | money }}</td></tr>
<tr><th>Discount {{ invoice.promoCode }}</th><td style="text-align:end">{{ invoice.discount | money }}</td></tr>
<tr><th>VAT ({{ invoice.vatRate }}%)</th><td style="text-align:end">{{ invoice.vatAmount | money }}</td></tr>
<tr><th>Total</th><td style="text-align:end"><strong>{{ invoice.total | money }}</strong></td></tr>
</table>
<h3 style="margin-top:18px">How to pay</h3>
<p>Pay by card on the customer portal, or by bank transfer to {{ billing.bankAccountName }}, {{ billing.bankName }}, IBAN {{ billing.bankIban }}, SWIFT {{ billing.bankSwift }}. Quote the invoice number as the reference and upload the transfer proof on the portal.</p>`,
  },
  {
    code: 'receipt', name: 'Payment receipt', description: 'Receipt issued when an invoice is paid (billing)',
    body: `<h1>Payment receipt</h1>
<table>
<tr><th style="width:35%">Invoice</th><td><strong>{{ invoice.number }}</strong></td></tr>
<tr><th>Paid on</th><td>{{ invoice.paidAt | date }}</td></tr>
<tr><th>Received from</th><td>{{ customer.name }} · {{ customer.email }}</td></tr>
<tr><th>Method</th><td>{{ invoice.paymentMethod }} {{ invoice.paymentReference }}</td></tr>
<tr><th>Amount received</th><td><strong>{{ invoice.total | money }}</strong> (VAT {{ invoice.vatAmount | money }} included)</td></tr>
<tr><th>Supplier TRN</th><td>{{ billing.trn }}</td></tr>
</table>
<p style="margin-top:20px">Thank you. This receipt confirms full payment of the invoice above.</p>`,
  },
];

const ask = { key: 'more_info', label: 'Ask the applicant', returnToApplicant: true, requiresComment: true, email: 'information_requested' };
const reject = { key: 'reject', label: 'Reject', to: 'rejected', requiresComment: true, style: 'danger', email: 'request_rejected' };

export const COMPANY_NEW_PROCESS = {
  initialStage: 'name_booking',
  stages: [
    {
      key: 'name_booking', name: 'Name booking', customerLabel: 'Name review', type: 'WORK', next: 'payment_review', emails: ['request_received'],
      tasks: [{
        key: 'check_name', name: 'Check the proposed names', queue: 'licensing', assignment: 'AUTO', slaHours: 8,
        instructions: 'Check the first proposed name against the register and the naming rules. If it cannot be used but a later choice can, ask the applicant to reorder the names.',
        actions: [{ key: 'approve', label: 'Name approved', style: 'primary' }, ask, reject],
      }],
    },
    {
      key: 'payment_review', name: 'Payment review', customerLabel: 'Payment review', type: 'WORK', next: 'cs0_verification',
      tasks: [{
        key: 'verify_payment', name: 'Verify the payment', queue: 'finance', assignment: 'AUTO', slaHours: 8,
        instructions: 'Card payments complete this task by themselves. For a bank transfer, check the money arrived in the account and matches the invoice, then confirm.',
        actions: [
          { key: 'received', label: 'Payment received', style: 'primary', hooks: ['payment.confirm'] },
          { key: 'proof_invalid', label: 'Transfer not received', returnToApplicant: true, requiresComment: true, email: 'information_requested', hooks: ['payment.reject'] },
          reject,
        ],
      }],
    },
    {
      key: 'cs0_verification', name: 'CS0 verification', customerLabel: 'Compliance review', type: 'WORK', next: 'security_approval',
      tasks: [{
        key: 'kyc', name: 'Verify KYC documents', queue: 'compliance', assignment: 'AUTO', slaHours: 16,
        instructions: 'Check every passport and certificate against the details entered, screen the people and the activities, and check the beneficial owners add up.',
        actions: [{ key: 'verified', label: 'KYC verified', style: 'primary' }, ask, reject],
      }],
    },
    {
      key: 'security_approval', name: 'Security approval', customerLabel: 'Compliance review', type: 'WORK', next: 'under_process',
      tasks: [{
        key: 'security', name: 'Security approval', queue: 'managers', assignment: 'AUTO', slaHours: 16,
        actions: [{ key: 'approved', label: 'Approve', style: 'primary' }, reject],
      }],
    },
    {
      key: 'under_process', name: 'Under process', customerLabel: 'Licence being prepared', type: 'WORK', next: 'documents',
      tasks: [{
        key: 'issue', name: 'Issue the licence', queue: 'licensing', assignment: 'AUTO', slaHours: 8,
        instructions: 'Final check of the company details. Issuing gives the company its licence number and generates the documents.',
        actions: [{ key: 'issue', label: 'Issue the licence', style: 'primary' }],
      }],
    },
    {
      key: 'documents', name: 'Documents issued', customerLabel: 'Documents being prepared', type: 'WORK', next: 'released',
      hooks: ['company.activate'], documents: ['licence', 'certificate_of_formation', 'moa', 'share_register', 'lease_agreement'],
      tasks: [{
        key: 'release', name: 'Check and release the documents', queue: 'licensing', assignment: 'AUTO', slaHours: 4,
        instructions: 'Open each generated document on this page. When they are right, release them to the customer.',
        actions: [{ key: 'release', label: 'Release to the customer', style: 'primary' }],
      }],
    },
    { key: 'released', name: 'Completed and released', customerLabel: 'Completed', type: 'END', outcome: 'COMPLETED', emails: ['request_completed'], tasks: [] },
    { key: 'rejected', name: 'Rejected', customerLabel: 'Rejected', type: 'END', outcome: 'REJECTED', hooks: ['company.reject'], tasks: [] },
  ],
};

/** Idempotent: creates what is missing, never overwrites what admins changed. */
export async function seedFormation(prisma: PrismaClient, tenantId: string) {
  for (const t of DOCS) {
    if (await prisma.template.findFirst({ where: { tenantId, code: t.code } })) continue;
    await prisma.template.create({ data: { tenantId, code: t.code, name: t.name, channel: 'DOCUMENT', description: t.description, body: t.body } });
  }
  let service = await prisma.service.findFirst({ where: { tenantId, code: 'company_formation' } });
  if (!service) {
    const process = await prisma.process.create({
      data: {
        tenantId, code: 'company_new', name: 'Company new', description: 'Name booking → payment review → CS0 verification → security approval → under process → documents → released',
        versions: { create: { tenantId, version: 1, status: 'PUBLISHED', publishedAt: new Date(), definition: COMPANY_NEW_PROCESS as unknown as Prisma.InputJsonValue } },
      },
    });
    service = await prisma.service.create({
      data: {
        tenantId, code: 'company_formation', name: 'Company formation', nameAr: 'تأسيس شركة', category: 'CORPORATE', active: true, processId: process.id,
        description: 'New company through the customer portal wizard. The application, people and payment come from the wizard, so the service has no form.',
      },
    });
  }
  const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
  const settings = (tenant.settings ?? {}) as Record<string, unknown>;
  const initial = (settings.initialServices ?? {}) as Record<string, string>;
  if (!initial.COMPANY_FORMATION) {
    await prisma.tenant.update({ where: { id: tenantId }, data: { settings: { ...settings, initialServices: { ...initial, COMPANY_FORMATION: service.id } } as Prisma.InputJsonValue } });
  }
}
