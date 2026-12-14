export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }

export interface Preferences { email: boolean; sms: boolean; whatsapp: boolean; marketing: boolean }
export interface Me { id: string; email: string; firstName: string; lastName: string; phone: string | null; locale: string; preferences: Preferences; createdAt: string }

export type RequestStatus = 'DRAFT' | 'SUBMITTED' | 'IN_PROGRESS' | 'NEED_MORE_INFO' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
export type ApplicationStatus = 'DRAFT' | 'AWAITING_PAYMENT' | 'SUBMITTED' | 'CANCELLED';
export type InvoiceStatus = 'UNPAID' | 'PENDING_REVIEW' | 'PAID' | 'CANCELLED';
export type CompanyStatus = 'IN_FORMATION' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED' | 'EXPIRED' | 'CANCELLED';
export type FormationType = 'STANDARD' | 'FAWRI' | 'REDOMICILIATION';
export type CompanyRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export interface Named { id: string; name: string; nameAr?: string | null; code?: string | null }

export interface Package extends Named { code: string; price: number; visaQuota: number; includedActivities: number; licenceType: string | null; durationMonths: number; description: string | null }
export interface LegalForm extends Named { code: string; minShareholders: number; maxShareholders: number | null; corporateShareholders: boolean; description: string | null }
export interface Fee { code: string; name: string; amount: number; vatable: boolean; category: string; description?: string }
export interface FormationRules {
  formationTypes: FormationType[]; preferredNames: number; allowReservedName: boolean; translationMethods: NameTranslation[]; maxActivities: number;
  guidedActivitySelection: boolean; passportSpecialPageRequired: boolean; immigrationQuestions: boolean; termsText: string; termsTextAr: string;
}
export interface Catalog { open: boolean; vatRate: number; rules: FormationRules; packages: Package[]; legalForms: LegalForm[]; addons: Fee[]; fees: Fee[] }

export interface Activity extends Named { code: string; licenceType: string | null; category: Named | null; division: Named | null; approval: string | null; description: string | null; notOnline: boolean }
export interface Country { id: string; code: string; name: string; nameAr: string | null; dialCode: string | null }

export type PersonRole = 'SHAREHOLDER' | 'DIRECTOR' | 'MANAGER' | 'SECRETARY' | 'UBO';
export interface Person {
  key: string; kind: 'INDIVIDUAL' | 'CORPORATE'; roles: PersonRole[];
  firstName?: string; lastName?: string; fullNameAr?: string; corporateName?: string; countryId?: string; placeOfBirthId?: string; dateOfBirth?: string;
  passportNumber?: string; passportCountryId?: string; passportIssuePlace?: string; passportIssueDate?: string; passportExpiry?: string; registrationNumber?: string;
  email?: string; phone?: string; address?: string; addressCountryId?: string; city?: string;
  visitedUae?: boolean; hasResidenceVisa?: boolean; insideUae?: boolean;
  sharePercent?: number; passportFileId?: string; passportSpecialFileId?: string; photoFileId?: string; coiFileId?: string; throughKey?: string;
}
export type KnownPerson = Omit<Person, 'key' | 'roles' | 'sharePercent' | 'throughKey'>;

export type NameTranslation = 'DIRECT' | 'PHONETIC' | 'OWN';
export interface ApplicationData {
  package?: { formationType: FormationType; legalFormId: string; packageId: string; visasRequested: number; establishmentCard: boolean; addonCodes: string[] };
  activities?: { method: 'GUIDED' | 'SEARCH'; activityIds: string[]; primaryActivityId: string; description: string; turnover: string; sourceOfFunds: string; countryIds: string[]; website?: string };
  company?: {
    useReservedName: boolean; reservedName?: string; reservationFileId?: string; language?: 'EN' | 'AR'; names: string[]; translation?: NameTranslation; translatedName?: string;
    shareCapital: number; shareCount: number; officeType: OfficeType; email: string; phone: string; address?: string;
  };
  people?: Person[];
  remarks?: { hasRemarks: boolean; text?: string };
  terms?: { accepted: true };
  review?: { promoCode?: string };
}

export const STEPS = ['package', 'activities', 'company', 'shareholders', 'managers', 'remarks', 'terms', 'review', 'payment'] as const;
export type StepKey = (typeof STEPS)[number];
export const OFFICE_TYPES = ['FLEXI_DESK', 'SHARED_OFFICE', 'PRIVATE_OFFICE'] as const;
export type OfficeType = (typeof OFFICE_TYPES)[number];
export const TURNOVER = ['UP_TO_500K', '500K_2M', '2M_10M', 'OVER_10M'] as const;
export const FUNDS = ['PERSONAL_SAVINGS', 'BUSINESS_INCOME', 'INVESTORS', 'LOAN', 'INHERITANCE', 'OTHER'] as const;

export interface QuoteLine { code: string; description: string; quantity: number; unitAmount: number; amount: number; vatable: boolean }
export interface Quote { lines: QuoteLine[]; subtotal: number; discount: number; vatRate: number; vatAmount: number; total: number; promoCode: string | null; promoError: string | null }

export interface Payment { id: string; method: 'CARD' | 'BANK_TRANSFER'; status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REJECTED' | 'CANCELLED'; amount: number; reference: string | null; reviewNote: string | null; createdAt: string }
export interface Invoice {
  id: string; number: string; purpose: string; status: InvoiceStatus; subtotal: number; discount: number; vatAmount: number; total: number; currency: string;
  issuedAt: string; paidAt: string | null; invoiceFileId: string | null; receiptFileId: string | null; applicationId: string | null; requestId: string | null; payments?: Payment[];
  lines?: QuoteLine[]; vatRate?: string | number; promoCode?: string | null;
}

export interface Application {
  id: string; type: FormationType; status: ApplicationStatus; completed: string[]; data: ApplicationData;
  createdAt: string; updatedAt: string; submittedAt: string | null; companyId: string | null;
  steps: StepKey[]; quote: Quote; invoice: Invoice | null; request: { id: string; number: string; status: RequestStatus } | null;
  can: { edit: boolean; amend: boolean; checkout: boolean; pay: boolean; cancel: boolean };
}
export interface ApplicationSummary { id: string; type: FormationType; status: ApplicationStatus; completed: string[]; name: string | null; companyId: string | null; requestId: string | null; updatedAt: string }

export interface RequestRow {
  id: string; number: string; status: RequestStatus; statusLabel: string; stageKey: string | null; submittedAt: string | null; closedAt: string | null; updatedAt: string;
  service: { name: string; nameAr: string | null; category: string }; company: { id: string; name: string } | null;
}
export interface DocumentRow { id: string; name: string; fileId: string; createdAt: string; verifyCode: string | null; requestNumber?: string }
export interface RequestDetail {
  id: string; number: string; status: RequestStatus; statusLabel: string; source: string;
  service: { name: string; nameAr: string | null; category: string }; company: { id: string; name: string; status: CompanyStatus; licenceNumber: string | null } | null;
  submittedAt: string | null; closedAt: string | null; createdAt: string;
  progress: { labels: string[]; current: string | null }; returnedComment: string | null;
  documents: DocumentRow[];
  invoices: { id: string; number: string; status: InvoiceStatus; total: number; invoiceFileId: string | null; receiptFileId: string | null; payments: { status: string; method: string; reviewNote: string | null }[] }[];
  applicationId: string | null;
  events: { id: string; at: string; type: string; summary: string }[];
  cancelRequestedAt: string | null; cancelReason: string | null;
  can: { amend: boolean; pay: boolean; payInvoiceId: string | null; cancel: boolean };
}

export interface CompanyRow { id: string; name: string; status: CompanyStatus; licenceNumber: string | null; issueDate: string | null; expiryDate: string | null; role: CompanyRole }
export interface CompanyDetail extends CompanyRow {
  nameAr: string | null; licenceType: string | null; formationType: FormationType; shareCapital: number | null; shareCount: number | null; visaQuota: number; establishmentCard: boolean;
  officeType: OfficeType | null; email: string | null; phone: string | null; address: string | null;
  legalForm: Named | null; package: Named | null;
  activities: (Named & { isPrimary: boolean })[];
  people: { id: string; roles: PersonRole[]; kind: 'INDIVIDUAL' | 'CORPORATE'; name: string; country: string | null; sharePercent: number | null }[];
  documents: DocumentRow[];
}
export interface CompanyUser { id: string; role: CompanyRole; invitedEmail: string | null; createdAt: string; pending: boolean; customer: { id: string; firstName: string; lastName: string; email: string; lastLoginAt: string | null } | null }

export interface Dashboard {
  formationOpen: boolean;
  applications: ApplicationSummary[];
  companies: CompanyRow[];
  recentRequests: RequestRow[];
  unpaidInvoices: { id: string; number: string; total: number; applicationId: string | null; requestId: string | null; issuedAt: string }[];
  counts: { openRequests: number; actionNeeded: number; companies: number };
}

export interface Help {
  faqs: (Named & { items: { id: string; question: string; questionAr: string | null; answer: string; answerAr: string | null }[] })[];
  tutorials: (Named & { url: string | null; description: string | null; category: string | null })[];
  enquiryTypes: Named[];
  contacts: { id: string; name: string; email?: string; phone?: string; department?: string; description?: string }[];
  bank: { name: string | null; accountName: string | null; iban: string | null; swift: string | null; trn: string | null };
}

export interface Verification {
  code: string; name: string; issuedAt: string; issuer: string; sha256: string | null; valid: boolean; revokedAt: string | null; reference: string;
  company: { name: string; licenceNumber: string | null; status: CompanyStatus; expiryDate: string | null } | null;
}
