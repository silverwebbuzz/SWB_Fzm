import { DIAL_CODES } from './dial-codes';
import type { MasterField } from './fields';

/** Groups on the masters page, in display order. */
export const MASTER_SECTIONS = ['ACTIVITY', 'GENERAL', 'PEOPLE', 'DOCUMENTS', 'NOTES', 'CMS', 'BANKING', 'OTHER'] as const;
export type MasterSection = (typeof MASTER_SECTIONS)[number];

export interface SystemMasterType {
  key: string;
  section: MasterSection;
  name: string;
  nameAr: string;
  description: string;
  fields: MasterField[];
}

const RISK = [
  { value: 'LOW', label: 'Low', labelAr: 'منخفض' },
  { value: 'MEDIUM', label: 'Medium', labelAr: 'متوسط' },
  { value: 'HIGH', label: 'High', labelAr: 'مرتفع' },
];
const FILES = [
  { value: 'PDF', label: 'PDF only' },
  { value: 'IMAGE', label: 'Image only (JPG, PNG)' },
  { value: 'PDF_IMAGE', label: 'PDF or image' },
];
const LICENCE = [
  { value: 'COMMERCIAL', label: 'Commercial', labelAr: 'تجاري' },
  { value: 'PROFESSIONAL', label: 'Professional', labelAr: 'مهني' },
  { value: 'INDUSTRIAL', label: 'Industrial', labelAr: 'صناعي' },
  { value: 'SERVICE', label: 'Service', labelAr: 'خدمي' },
  { value: 'EDUCATIONAL', label: 'Educational', labelAr: 'تعليمي' },
];

/** Master types every tenant gets. Their fields are kept in step with this file by the seed. */
export const SYSTEM_MASTER_TYPES: SystemMasterType[] = [
  { key: 'activity_category', section: 'ACTIVITY', name: 'Activity categories', nameAr: 'فئات الأنشطة', description: 'Groups of business activities', fields: [] },
  { key: 'division', section: 'ACTIVITY', name: 'Divisions', nameAr: 'الأقسام', description: 'Economic divisions that activities belong to', fields: [] },
  {
    key: 'approval_authority', section: 'ACTIVITY', name: 'Approval authorities', nameAr: 'جهات الموافقة', description: 'Government bodies whose approval some activities need',
    fields: [{ key: 'website', label: 'Website', type: 'text', maxLength: 200 }],
  },
  {
    key: 'activity', section: 'ACTIVITY', name: 'Business activities', nameAr: 'الأنشطة التجارية', description: 'Licensable activities, with category, division and approval authority',
    fields: [
      { key: 'categoryId', label: 'Category', labelAr: 'الفئة', type: 'reference', refType: 'activity_category', required: true, inList: true },
      { key: 'divisionId', label: 'Division', labelAr: 'القسم', type: 'reference', refType: 'division', inList: true },
      { key: 'licenceType', label: 'Licence type', labelAr: 'نوع الرخصة', type: 'select', options: LICENCE, required: true, inList: true },
      { key: 'approvalAuthorityId', label: 'Approval authority', labelAr: 'جهة الموافقة', type: 'reference', refType: 'approval_authority' },
      { key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true },
      { key: 'description', label: 'Description', labelAr: 'الوصف', type: 'textarea' },
      { key: 'notOnline', label: 'Not available online', labelAr: 'غير متاح عبر البوابة', type: 'boolean' },
    ],
  },
  {
    key: 'legal_form', section: 'GENERAL', name: 'Legal forms', nameAr: 'الأشكال القانونية', description: 'Company types that can be formed',
    fields: [
      { key: 'minShareholders', label: 'Minimum shareholders', type: 'number', min: 1, inList: true },
      { key: 'maxShareholders', label: 'Maximum shareholders', type: 'number', min: 1, inList: true },
      { key: 'corporateShareholders', label: 'Corporate shareholders allowed', type: 'boolean', inList: true },
      { key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true },
      { key: 'description', label: 'Description for customers', labelAr: 'الوصف للعملاء', type: 'textarea' },
    ],
  },
  {
    key: 'country', section: 'GENERAL', name: 'Countries', nameAr: 'الدول', description: 'Countries and nationalities, with screening risk',
    fields: [
      { key: 'nationality', label: 'Nationality', labelAr: 'الجنسية', type: 'text', maxLength: 80 },
      { key: 'dialCode', label: 'Dial code', type: 'text', maxLength: 8, inList: true },
      { key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true },
    ],
  },
  { key: 'designation', section: 'PEOPLE', name: 'Designations', nameAr: 'المسميات الوظيفية', description: 'Job titles for employees, managers and directors',
    fields: [{ key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true }],
  },
  {
    key: 'package', section: 'GENERAL', name: 'Packages', nameAr: 'الباقات', description: 'Licence packages with price and visa allocation',
    fields: [
      { key: 'licenceType', label: 'Licence type', type: 'select', options: LICENCE, inList: true },
      { key: 'price', label: 'Price (AED)', labelAr: 'السعر (درهم)', type: 'money', required: true, min: 0, inList: true },
      { key: 'visaQuota', label: 'Visa quota', labelAr: 'حصة التأشيرات', type: 'number', min: 0, max: 100, inList: true },
      { key: 'includedActivities', label: 'Activities included', labelAr: 'الأنشطة المشمولة', type: 'number', min: 1, max: 50, inList: true },
      { key: 'durationMonths', label: 'Duration (months)', type: 'number', min: 1, max: 60 },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
  },
  {
    key: 'holiday', section: 'GENERAL', name: 'Holidays', nameAr: 'العطلات', description: 'Days off. SLA timers skip them.',
    fields: [
      { key: 'date', label: 'Date', labelAr: 'التاريخ', type: 'date', required: true, inList: true },
      { key: 'endDate', label: 'Last day (if several)', labelAr: 'آخر يوم', type: 'date', inList: true },
    ],
  },
  {
    key: 'promo_code', section: 'GENERAL', name: 'Promo codes', nameAr: 'رموز الخصم', description: 'Discount codes (applied by billing from Phase 3)',
    fields: [
      { key: 'discountType', label: 'Discount type', type: 'select', required: true, inList: true, options: [{ value: 'PERCENT', label: 'Percentage' }, { value: 'AMOUNT', label: 'Fixed amount (AED)' }] },
      { key: 'value', label: 'Value', type: 'number', required: true, min: 0, inList: true },
      { key: 'validFrom', label: 'Valid from', type: 'date', inList: true },
      { key: 'validTo', label: 'Valid to', type: 'date', inList: true },
      { key: 'maxUses', label: 'Maximum uses', type: 'number', min: 1 },
    ],
  },
  {
    key: 'fee', section: 'GENERAL', name: 'Fees', nameAr: 'الرسوم', description: 'Fee schedule used for quotes and invoices. Formation fees use fixed codes (REGISTRATION, EXTRA_ACTIVITY, IMMIGRATION_CARD, FAWRI, REDOMICILIATION); add-ons are offered in the formation wizard.',
    fields: [
      { key: 'amount', label: 'Amount (AED, before VAT)', labelAr: 'المبلغ (درهم، قبل الضريبة)', type: 'money', required: true, min: 0, inList: true },
      { key: 'category', label: 'Used for', labelAr: 'الاستخدام', type: 'select', required: true, inList: true, options: [{ value: 'FORMATION', label: 'Formation fee' }, { value: 'ADDON', label: 'Add-on (customer chooses)' }, { value: 'SERVICE', label: 'Service fee' }] },
      { key: 'vatable', label: 'VAT applies', labelAr: 'تخضع للضريبة', type: 'boolean', inList: true },
      { key: 'description', label: 'Description for the customer', type: 'textarea', maxLength: 500 },
    ],
  },
  {
    key: 'document_type', section: 'DOCUMENTS', name: 'Document types', nameAr: 'أنواع المستندات', description: 'Documents applicants upload. Combine them into document groups for services.',
    fields: [
      { key: 'description', label: 'Instructions for the applicant', labelAr: 'تعليمات لمقدم الطلب', type: 'textarea', maxLength: 500 },
      { key: 'fileTypes', label: 'Accepted files', labelAr: 'الملفات المقبولة', type: 'select', options: FILES, inList: true },
      { key: 'hasExpiry', label: 'Ask for the expiry date', labelAr: 'طلب تاريخ الانتهاء', type: 'boolean', inList: true },
    ],
  },
  { key: 'note_category', section: 'NOTES', name: 'Note categories', nameAr: 'فئات الملاحظات', description: 'Categories for internal notes on requests', fields: [] },
  {
    key: 'note_subcategory', section: 'NOTES', name: 'Note subcategories', nameAr: 'الفئات الفرعية للملاحظات', description: 'Finer topics within a note category',
    fields: [{ key: 'categoryId', label: 'Category', labelAr: 'الفئة', type: 'reference', refType: 'note_category', required: true, inList: true }],
  },
  {
    key: 'rejection_reason', section: 'NOTES', name: 'Rejection reasons', nameAr: 'أسباب الرفض', description: 'Standard reasons for rejecting a request, some of which add the applicant to the watchlist',
    fields: [
      { key: 'description', label: 'Wording for the applicant', type: 'textarea', maxLength: 1000 },
      { key: 'watchlist', label: 'Add to watchlist', labelAr: 'إضافة إلى قائمة المراقبة', type: 'boolean', inList: true },
    ],
  },
  {
    key: 'enquiry_type', section: 'CMS', name: 'Enquiry types', nameAr: 'أنواع الاستفسارات', description: 'Topics customers choose when they contact the free zone',
    fields: [
      { key: 'email', label: 'Team email', type: 'text', maxLength: 200, inList: true },
      { key: 'slaHours', label: 'Reply within (working hours)', type: 'number', min: 1, max: 720, inList: true },
    ],
  },
  { key: 'faq_category', section: 'CMS', name: 'FAQ categories', nameAr: 'فئات الأسئلة الشائعة', description: 'Groups of frequently asked questions', fields: [] },
  {
    key: 'faq', section: 'CMS', name: 'FAQs', nameAr: 'الأسئلة الشائعة', description: 'Questions and answers for the customer portal. The name is the question.',
    fields: [
      { key: 'categoryId', label: 'Category', labelAr: 'الفئة', type: 'reference', refType: 'faq_category', required: true, inList: true },
      { key: 'answer', label: 'Answer', labelAr: 'الإجابة', type: 'textarea', required: true, maxLength: 5000 },
      { key: 'answerAr', label: 'Answer (Arabic)', labelAr: 'الإجابة بالعربية', type: 'textarea', maxLength: 5000 },
    ],
  },
  { key: 'tutorial_category', section: 'CMS', name: 'Tutorial categories', nameAr: 'فئات الشروحات', description: 'Groups of how-to videos and guides', fields: [] },
  {
    key: 'tutorial', section: 'CMS', name: 'Tutorials', nameAr: 'الشروحات', description: 'How-to videos and guides for customers',
    fields: [
      { key: 'categoryId', label: 'Category', labelAr: 'الفئة', type: 'reference', refType: 'tutorial_category', required: true, inList: true },
      { key: 'url', label: 'Video or page link', type: 'text', maxLength: 500, inList: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
  },
  {
    key: 'bank', section: 'BANKING', name: 'Banks', nameAr: 'البنوك', description: 'Banks for account opening and payment details',
    fields: [
      { key: 'swiftCode', label: 'SWIFT code', type: 'text', maxLength: 11, inList: true },
      { key: 'partner', label: 'Account opening partner', labelAr: 'شريك فتح الحسابات', type: 'boolean', inList: true },
      { key: 'website', label: 'Website', type: 'text', maxLength: 200 },
    ],
  },
  {
    key: 'bank_branch', section: 'BANKING', name: 'Bank branches', nameAr: 'فروع البنوك', description: 'Branches customers can choose for account opening',
    fields: [
      { key: 'bankId', label: 'Bank', labelAr: 'البنك', type: 'reference', refType: 'bank', required: true, inList: true },
      { key: 'city', label: 'City', labelAr: 'المدينة', type: 'text', maxLength: 80, inList: true },
      { key: 'address', label: 'Address', type: 'textarea', maxLength: 500 },
    ],
  },
  {
    key: 'kpi', section: 'OTHER', name: 'KPIs', nameAr: 'مؤشرات الأداء', description: 'Performance indicators and their targets (reports from Phase 8)',
    fields: [
      { key: 'unit', label: 'Unit', type: 'select', required: true, inList: true, options: [{ value: 'COUNT', label: 'Count' }, { value: 'PERCENT', label: 'Percent' }, { value: 'HOURS', label: 'Hours' }, { value: 'DAYS', label: 'Days' }, { value: 'AED', label: 'AED' }] },
      { key: 'target', label: 'Target', type: 'number', inList: true },
      { key: 'direction', label: 'Better when', type: 'select', inList: true, options: [{ value: 'HIGHER', label: 'Higher' }, { value: 'LOWER', label: 'Lower' }] },
      { key: 'description', label: 'How it is measured', type: 'textarea' },
    ],
  },
  {
    key: 'facility', section: 'OTHER', name: 'Facilities', nameAr: 'المرافق', description: 'Meeting rooms, desks and other bookable spaces (bookings from Phase 6)',
    fields: [
      { key: 'facilityType', label: 'Type', type: 'select', required: true, inList: true, options: [{ value: 'MEETING_ROOM', label: 'Meeting room' }, { value: 'DESK', label: 'Desk' }, { value: 'OFFICE', label: 'Office' }, { value: 'EVENT_SPACE', label: 'Event space' }] },
      { key: 'capacity', label: 'Capacity (people)', type: 'number', min: 1, max: 1000, inList: true },
      { key: 'hourlyRate', label: 'Hourly rate (AED)', type: 'money', min: 0, inList: true },
      { key: 'location', label: 'Location', type: 'text', maxLength: 200 },
    ],
  },
  {
    key: 'contact_directory', section: 'OTHER', name: 'Contact directory', nameAr: 'دليل الاتصال', description: 'Departments and contacts shown to customers',
    fields: [
      { key: 'department', label: 'Department', type: 'text', maxLength: 120, inList: true },
      { key: 'email', label: 'Email', type: 'text', maxLength: 200, inList: true },
      { key: 'phone', label: 'Phone', type: 'text', maxLength: 40, inList: true },
    ],
  },
];

export interface SampleItem {
  code: string;
  name: string;
  nameAr?: string;
  attributes?: Record<string, unknown>;
}

/** ISO 3166-1 alpha-2 codes. Names (English and Arabic) come from the runtime's ICU data. */
const ISO2 =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ');

function countries(): SampleItem[] {
  const en = new Intl.DisplayNames(['en'], { type: 'region' });
  const ar = new Intl.DisplayNames(['ar'], { type: 'region' });
  return ISO2.map((c) => ({ code: c, name: en.of(c) ?? c, nameAr: ar.of(c) ?? undefined, attributes: DIAL_CODES[c] ? { dialCode: DIAL_CODES[c] } : undefined }));
}

/**
 * Starter data so the screens are usable. The real activity list (2,500+) and packages come
 * from the free zone and are loaded with CSV import. Islamic holidays depend on moon sighting:
 * add them when they are announced.
 */
export function sampleItems(): Record<string, SampleItem[]> {
  const cat = (code: string, name: string, nameAr: string) => ({ code, name, nameAr });
  const sub = (code: string, name: string, refType: string, parent: string) => ({ code, name, attributes: { categoryId: `@${refType}:${parent}` } });
  const doc = (code: string, name: string, nameAr: string, fileTypes: string, hasExpiry: boolean, description?: string) => ({ code, name, nameAr, attributes: { fileTypes, hasExpiry, description } });
  const act = (code: string, name: string, categoryCode: string, divisionCode: string, licenceType: string, riskLevel = 'LOW', approval?: string) => ({
    code, name, attributes: { categoryId: `@activity_category:${categoryCode}`, divisionId: `@division:${divisionCode}`, licenceType, riskLevel, approvalAuthorityId: approval ? `@approval_authority:${approval}` : undefined },
  });
  return {
    activity_category: [
      cat('TRD', 'Trading', 'تجارة'), cat('SRV', 'Services', 'خدمات'), cat('CNS', 'Consultancy', 'استشارات'),
      cat('TEC', 'Technology', 'تكنولوجيا'), cat('MED', 'Media', 'إعلام'), cat('EDU', 'Education & training', 'تعليم وتدريب'), cat('IND', 'Industrial', 'صناعة'),
    ],
    division: [
      cat('G46', 'Wholesale trade', 'تجارة الجملة'), cat('G47', 'Retail trade', 'تجارة التجزئة'), cat('J62', 'Computer programming and consultancy', 'البرمجة والاستشارات الحاسوبية'),
      cat('M70', 'Management consultancy', 'الاستشارات الإدارية'), cat('M73', 'Advertising and market research', 'الإعلان وأبحاث السوق'), cat('P85', 'Education', 'التعليم'),
      cat('C10', 'Manufacture of food products', 'صناعة المنتجات الغذائية'), cat('N82', 'Office administrative and support', 'الأعمال الإدارية والدعم'),
    ],
    approval_authority: [
      cat('NONE', 'No external approval', 'لا تحتاج موافقة خارجية'), cat('MOHAP', 'Ministry of Health and Prevention', 'وزارة الصحة ووقاية المجتمع'),
      cat('UAEMC', 'UAE Media Council', 'مجلس الإمارات للإعلام'), cat('SCA', 'Securities and Commodities Authority', 'هيئة الأوراق المالية والسلع'),
      cat('CBUAE', 'Central Bank of the UAE', 'مصرف الإمارات العربية المتحدة المركزي'), cat('KHDA', 'Knowledge and Human Development Authority', 'هيئة المعرفة والتنمية البشرية'),
    ],
    activity: [
      act('4610.01', 'General trading', 'TRD', 'G46', 'COMMERCIAL', 'MEDIUM'),
      act('4630.02', 'Foodstuff trading', 'TRD', 'G46', 'COMMERCIAL'),
      act('4641.01', 'Textiles and garments trading', 'TRD', 'G46', 'COMMERCIAL'),
      act('4651.01', 'Computer equipment trading', 'TRD', 'G46', 'COMMERCIAL'),
      act('4649.11', 'Perfumes and cosmetics trading', 'TRD', 'G46', 'COMMERCIAL'),
      act('4772.01', 'Medical equipment trading', 'TRD', 'G47', 'COMMERCIAL', 'MEDIUM', 'MOHAP'),
      act('4791.01', 'E-commerce', 'TRD', 'G47', 'COMMERCIAL'),
      act('4662.05', 'Precious metals and jewellery trading', 'TRD', 'G46', 'COMMERCIAL', 'HIGH'),
      act('6201.01', 'Software development', 'TEC', 'J62', 'PROFESSIONAL'),
      act('6202.01', 'IT consultancy', 'TEC', 'J62', 'PROFESSIONAL'),
      act('6311.01', 'Data processing and hosting', 'TEC', 'J62', 'SERVICE'),
      act('6209.02', 'Cyber security consultancy', 'TEC', 'J62', 'PROFESSIONAL'),
      act('7020.01', 'Management consultancy', 'CNS', 'M70', 'PROFESSIONAL'),
      act('7020.04', 'Human resources consultancy', 'CNS', 'M70', 'PROFESSIONAL'),
      act('6619.02', 'Financial consultancy', 'CNS', 'M70', 'PROFESSIONAL', 'HIGH', 'SCA'),
      act('7020.11', 'Real estate consultancy', 'CNS', 'M70', 'PROFESSIONAL', 'MEDIUM'),
      act('7310.01', 'Advertising services', 'MED', 'M73', 'SERVICE', 'LOW', 'UAEMC'),
      act('7320.01', 'Market research', 'MED', 'M73', 'PROFESSIONAL'),
      act('5911.01', 'Video and film production', 'MED', 'M73', 'SERVICE', 'LOW', 'UAEMC'),
      act('7410.03', 'Graphic design', 'MED', 'M73', 'PROFESSIONAL'),
      act('8549.01', 'Training services', 'EDU', 'P85', 'EDUCATIONAL', 'LOW', 'KHDA'),
      act('8550.01', 'Educational consultancy', 'EDU', 'P85', 'PROFESSIONAL'),
      act('8211.01', 'Office administrative services', 'SRV', 'N82', 'SERVICE'),
      act('8230.01', 'Event organisation', 'SRV', 'N82', 'SERVICE'),
      act('1079.01', 'Packaged food production', 'IND', 'C10', 'INDUSTRIAL', 'MEDIUM'),
    ],
    legal_form: [
      { code: 'FZCO', name: 'Free Zone Company (FZCO)', nameAr: 'شركة منطقة حرة', attributes: { minShareholders: 1, maxShareholders: 50, corporateShareholders: true } },
      { code: 'FZE', name: 'Free Zone Establishment (FZE)', nameAr: 'مؤسسة منطقة حرة', attributes: { minShareholders: 1, maxShareholders: 1, corporateShareholders: true } },
      { code: 'BRF', name: 'Branch of a foreign company', nameAr: 'فرع شركة أجنبية', attributes: { minShareholders: 1, maxShareholders: 1, corporateShareholders: true } },
      { code: 'BRU', name: 'Branch of a UAE company', nameAr: 'فرع شركة إماراتية', attributes: { minShareholders: 1, maxShareholders: 1, corporateShareholders: true } },
    ],
    country: countries(),
    designation: [
      cat('MGR', 'Manager', 'مدير'), cat('DIR', 'Director', 'عضو مجلس إدارة'), cat('SEC', 'Secretary', 'سكرتير'), cat('GM', 'General Manager', 'مدير عام'),
      cat('ACC', 'Accountant', 'محاسب'), cat('SLS', 'Sales Executive', 'مندوب مبيعات'), cat('ENG', 'Software Engineer', 'مهندس برمجيات'), cat('PRO', 'Public Relations Officer', 'مندوب علاقات عامة'),
    ],
    package: [
      { code: 'FLEXI-0', name: 'Flexi desk, no visa (sample)', attributes: { licenceType: 'COMMERCIAL', price: 12500, visaQuota: 0, includedActivities: 3, durationMonths: 12 } },
      { code: 'FLEXI-1', name: 'Flexi desk, 1 visa (sample)', attributes: { licenceType: 'COMMERCIAL', price: 14900, visaQuota: 1, includedActivities: 3, durationMonths: 12 } },
      { code: 'OFFICE-3', name: 'Private office, 3 visas (sample)', attributes: { licenceType: 'COMMERCIAL', price: 32000, visaQuota: 3, includedActivities: 5, durationMonths: 12 } },
    ],
    holiday: [
      { code: '2026-COMMEMORATION', name: 'Commemoration Day', nameAr: 'يوم الشهيد', attributes: { date: '2026-12-01' } },
      { code: '2026-NATIONAL', name: 'National Day', nameAr: 'اليوم الوطني', attributes: { date: '2026-12-02', endDate: '2026-12-03' } },
      { code: '2027-NEWYEAR', name: "New Year's Day", nameAr: 'رأس السنة الميلادية', attributes: { date: '2027-01-01' } },
      { code: '2027-COMMEMORATION', name: 'Commemoration Day', nameAr: 'يوم الشهيد', attributes: { date: '2027-12-01' } },
      { code: '2027-NATIONAL', name: 'National Day', nameAr: 'اليوم الوطني', attributes: { date: '2027-12-02', endDate: '2027-12-03' } },
    ],
    fee: [
      { code: 'REGISTRATION', name: 'Registration fee', nameAr: 'رسوم التسجيل', attributes: { amount: 1000, category: 'FORMATION', vatable: true } },
      { code: 'EXTRA_ACTIVITY', name: 'Additional activity (each)', nameAr: 'نشاط إضافي', attributes: { amount: 1000, category: 'FORMATION', vatable: true, description: 'For each activity beyond those included in the package' } },
      { code: 'IMMIGRATION_CARD', name: 'Establishment (immigration) card', nameAr: 'بطاقة المنشأة', attributes: { amount: 2000, category: 'FORMATION', vatable: false, description: 'Needed before any visa can be issued' } },
      { code: 'FAWRI', name: 'Fawri fast-track', nameAr: 'المسار السريع (فوري)', attributes: { amount: 2500, category: 'FORMATION', vatable: true } },
      { code: 'REDOMICILIATION', name: 'Redomiciliation review', nameAr: 'مراجعة نقل التسجيل', attributes: { amount: 3000, category: 'FORMATION', vatable: true } },
      { code: 'BANK_ASSIST', name: 'Bank account opening assistance', nameAr: 'المساعدة في فتح حساب بنكي', attributes: { amount: 1500, category: 'ADDON', vatable: true, description: 'Introduction to a partner bank and help with the application' } },
      { code: 'ACCOUNTING_SETUP', name: 'Accounting setup', nameAr: 'إعداد المحاسبة', attributes: { amount: 2000, category: 'ADDON', vatable: true, description: 'Chart of accounts and bookkeeping for the first quarter' } },
      { code: 'VAT_REG', name: 'VAT registration', nameAr: 'التسجيل في ضريبة القيمة المضافة', attributes: { amount: 1250, category: 'ADDON', vatable: true } },
      { code: 'CT_REG', name: 'Corporate tax registration', nameAr: 'التسجيل في ضريبة الشركات', attributes: { amount: 750, category: 'ADDON', vatable: true } },
    ],
    promo_code: [{ code: 'WELCOME10', name: 'Welcome discount (sample)', attributes: { discountType: 'PERCENT', value: 10, maxUses: 100 } }],
    document_type: [
      doc('PASSPORT', 'Passport copy', 'نسخة جواز السفر', 'PDF_IMAGE', true, 'All pages with personal details, valid for at least 6 months'),
      doc('PHOTO', 'Passport-size photo', 'صورة شخصية', 'IMAGE', false, 'White background, taken in the last 6 months'),
      doc('EMIRATES_ID', 'Emirates ID', 'الهوية الإماراتية', 'PDF_IMAGE', true, 'Front and back'),
      doc('UAE_VISA', 'UAE residence visa', 'تأشيرة الإقامة', 'PDF_IMAGE', true),
      doc('ENTRY_STAMP', 'Entry stamp or permit', 'ختم الدخول', 'PDF_IMAGE', false),
      doc('CV', 'CV', 'السيرة الذاتية', 'PDF', false),
      doc('PROOF_ADDRESS', 'Proof of home address', 'إثبات العنوان', 'PDF_IMAGE', false, 'Utility bill or bank statement from the last 3 months'),
      doc('BANK_REF', 'Bank reference letter', 'خطاب مرجعي من البنك', 'PDF', false),
      doc('LEASE', 'Office lease (Ejari)', 'عقد الإيجار', 'PDF', true),
      doc('NOC_SPONSOR', 'NOC from current sponsor', 'عدم ممانعة من الكفيل', 'PDF', false),
      doc('COI', 'Certificate of incorporation (parent company)', 'شهادة التأسيس', 'PDF', false, 'Attested, for corporate shareholders'),
      doc('MOA_PARENT', 'Memorandum of association (parent company)', 'عقد التأسيس', 'PDF', false),
      doc('BOARD_RES', 'Board resolution', 'قرار مجلس الإدارة', 'PDF', false),
      doc('BUSINESS_PLAN', 'Business plan', 'خطة العمل', 'PDF', false),
      doc('EXT_APPROVAL', 'External approval letter', 'موافقة الجهة الخارجية', 'PDF', true, 'From the authority that regulates the activity'),
    ],
    note_category: [cat('GEN', 'General', 'عام'), cat('CMP', 'Compliance', 'الامتثال'), cat('FIN', 'Finance', 'المالية'), cat('CUS', 'Customer contact', 'التواصل مع العميل')],
    note_subcategory: [
      sub('GEN-INT', 'Internal remark', 'note_category', 'GEN'), sub('GEN-FU', 'Follow-up needed', 'note_category', 'GEN'),
      sub('CMP-KYC', 'KYC finding', 'note_category', 'CMP'), sub('CMP-SCR', 'Screening result', 'note_category', 'CMP'),
      sub('FIN-PAY', 'Payment', 'note_category', 'FIN'), sub('FIN-REF', 'Refund', 'note_category', 'FIN'),
      sub('CUS-CALL', 'Phone call', 'note_category', 'CUS'), sub('CUS-MEET', 'Meeting', 'note_category', 'CUS'),
    ],
    rejection_reason: [
      { code: 'INCOMPLETE', name: 'Incomplete documents', nameAr: 'مستندات غير مكتملة', attributes: { watchlist: false } },
      { code: 'ACTIVITY', name: 'Activity not permitted', nameAr: 'النشاط غير مسموح', attributes: { watchlist: false } },
      { code: 'AUTHORITY', name: 'External authority refused', nameAr: 'رفض الجهة الخارجية', attributes: { watchlist: false } },
      { code: 'SCREENING', name: 'Failed screening', nameAr: 'لم يجتز الفحص الأمني', attributes: { watchlist: true } },
      { code: 'FRAUD', name: 'False or forged documents', nameAr: 'مستندات مزورة', attributes: { watchlist: true } },
    ],
    enquiry_type: [
      { code: 'SETUP', name: 'Company setup', nameAr: 'تأسيس شركة', attributes: { slaHours: 8 } },
      { code: 'VISA', name: 'Visas and immigration', nameAr: 'التأشيرات والهجرة', attributes: { slaHours: 16 } },
      { code: 'BILLING', name: 'Invoices and payments', nameAr: 'الفواتير والمدفوعات', attributes: { slaHours: 16 } },
      { code: 'COMPLAINT', name: 'Complaint', nameAr: 'شكوى', attributes: { slaHours: 8 } },
      { code: 'OTHER', name: 'Other', nameAr: 'أخرى', attributes: { slaHours: 24 } },
    ],
    faq_category: [cat('SETUP', 'Company setup', 'تأسيس الشركات'), cat('VISA', 'Visas', 'التأشيرات'), cat('RENEW', 'Renewals', 'التجديد')],
    faq: [
      { code: 'SETUP-01', name: 'How long does company setup take?', attributes: { categoryId: '@faq_category:SETUP', answer: 'Most companies are licensed within 3 to 5 working days once all documents are in.' } },
      { code: 'VISA-01', name: 'How many visas does my package include?', attributes: { categoryId: '@faq_category:VISA', answer: 'Each package has a visa quota. You can see it on the package and on your dashboard.' } },
    ],
    tutorial_category: [cat('PORTAL', 'Using the portal', 'استخدام البوابة')],
    tutorial: [{ code: 'PORTAL-01', name: 'Submitting your first request', attributes: { categoryId: '@tutorial_category:PORTAL', description: 'A short walk through the request screens.' } }],
    bank: [
      { code: 'ENBD', name: 'Emirates NBD', nameAr: 'بنك الإمارات دبي الوطني', attributes: { swiftCode: 'EBILAEAD', partner: true } },
      { code: 'MASHREQ', name: 'Mashreq', nameAr: 'بنك المشرق', attributes: { swiftCode: 'BOMLAEAD', partner: true } },
      { code: 'WIO', name: 'Wio Bank', nameAr: 'بنك ويو', attributes: { partner: true } },
      { code: 'ADCB', name: 'Abu Dhabi Commercial Bank', nameAr: 'بنك أبوظبي التجاري', attributes: { swiftCode: 'ADCBAEAA', partner: false } },
      { code: 'FAB', name: 'First Abu Dhabi Bank', nameAr: 'بنك أبوظبي الأول', attributes: { swiftCode: 'NBADAEAA', partner: false } },
    ],
    bank_branch: [
      { code: 'ENBD-DXB-MAIN', name: 'Emirates NBD, Deira (sample)', attributes: { bankId: '@bank:ENBD', city: 'Dubai' } },
      { code: 'MASHREQ-DXB-BB', name: 'Mashreq, Business Bay (sample)', attributes: { bankId: '@bank:MASHREQ', city: 'Dubai' } },
    ],
    kpi: [
      { code: 'TAT-SETUP', name: 'Company setup turnaround', attributes: { unit: 'DAYS', target: 5, direction: 'LOWER' } },
      { code: 'SLA-MET', name: 'Tasks finished within SLA', attributes: { unit: 'PERCENT', target: 90, direction: 'HIGHER' } },
      { code: 'NEW-COS', name: 'New companies per month', attributes: { unit: 'COUNT', target: 50, direction: 'HIGHER' } },
    ],
    facility: [
      { code: 'MR-1', name: 'Meeting room 1 (sample)', attributes: { facilityType: 'MEETING_ROOM', capacity: 8, hourlyRate: 150 } },
      { code: 'HOT-DESK', name: 'Hot desk (sample)', attributes: { facilityType: 'DESK', capacity: 1, hourlyRate: 25 } },
    ],
    contact_directory: [
      { code: 'CS', name: 'Customer service (sample)', attributes: { department: 'Customer service', email: 'support@example.com', phone: '+971 4 000 0000' } },
      { code: 'FIN', name: 'Finance (sample)', attributes: { department: 'Finance', email: 'finance@example.com' } },
    ],
  };
}
