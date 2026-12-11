import type { MasterField } from './fields';

export interface SystemMasterType {
  key: string;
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
const LICENCE = [
  { value: 'COMMERCIAL', label: 'Commercial', labelAr: 'تجاري' },
  { value: 'PROFESSIONAL', label: 'Professional', labelAr: 'مهني' },
  { value: 'INDUSTRIAL', label: 'Industrial', labelAr: 'صناعي' },
  { value: 'SERVICE', label: 'Service', labelAr: 'خدمي' },
  { value: 'EDUCATIONAL', label: 'Educational', labelAr: 'تعليمي' },
];

/** Master types every tenant gets. Their fields are kept in step with this file by the seed. */
export const SYSTEM_MASTER_TYPES: SystemMasterType[] = [
  { key: 'activity_category', name: 'Activity categories', nameAr: 'فئات الأنشطة', description: 'Groups of business activities', fields: [] },
  { key: 'division', name: 'Divisions', nameAr: 'الأقسام', description: 'Economic divisions that activities belong to', fields: [] },
  {
    key: 'approval_authority', name: 'Approval authorities', nameAr: 'جهات الموافقة', description: 'Government bodies whose approval some activities need',
    fields: [{ key: 'website', label: 'Website', type: 'text', maxLength: 200 }],
  },
  {
    key: 'activity', name: 'Business activities', nameAr: 'الأنشطة التجارية', description: 'Licensable activities, with category, division and approval authority',
    fields: [
      { key: 'categoryId', label: 'Category', labelAr: 'الفئة', type: 'reference', refType: 'activity_category', required: true, inList: true },
      { key: 'divisionId', label: 'Division', labelAr: 'القسم', type: 'reference', refType: 'division', inList: true },
      { key: 'licenceType', label: 'Licence type', labelAr: 'نوع الرخصة', type: 'select', options: LICENCE, required: true, inList: true },
      { key: 'approvalAuthorityId', label: 'Approval authority', labelAr: 'جهة الموافقة', type: 'reference', refType: 'approval_authority' },
      { key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true },
      { key: 'description', label: 'Description', labelAr: 'الوصف', type: 'textarea' },
    ],
  },
  {
    key: 'legal_form', name: 'Legal forms', nameAr: 'الأشكال القانونية', description: 'Company types that can be formed',
    fields: [
      { key: 'minShareholders', label: 'Minimum shareholders', type: 'number', min: 1, inList: true },
      { key: 'maxShareholders', label: 'Maximum shareholders', type: 'number', min: 1, inList: true },
      { key: 'corporateShareholders', label: 'Corporate shareholders allowed', type: 'boolean', inList: true },
    ],
  },
  {
    key: 'country', name: 'Countries', nameAr: 'الدول', description: 'Countries and nationalities, with screening risk',
    fields: [
      { key: 'nationality', label: 'Nationality', labelAr: 'الجنسية', type: 'text', maxLength: 80 },
      { key: 'dialCode', label: 'Dial code', type: 'text', maxLength: 8, inList: true },
      { key: 'riskLevel', label: 'Risk level', labelAr: 'مستوى المخاطر', type: 'select', options: RISK, inList: true },
    ],
  },
  { key: 'designation', name: 'Designations', nameAr: 'المسميات الوظيفية', description: 'Job titles for employees, managers and directors', fields: [] },
  {
    key: 'package', name: 'Packages', nameAr: 'الباقات', description: 'Licence packages with price and visa allocation',
    fields: [
      { key: 'licenceType', label: 'Licence type', type: 'select', options: LICENCE, inList: true },
      { key: 'price', label: 'Price (AED)', labelAr: 'السعر (درهم)', type: 'money', required: true, min: 0, inList: true },
      { key: 'visaQuota', label: 'Visa quota', labelAr: 'حصة التأشيرات', type: 'number', min: 0, max: 100, inList: true },
      { key: 'durationMonths', label: 'Duration (months)', type: 'number', min: 1, max: 60 },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
  },
  {
    key: 'holiday', name: 'Holidays', nameAr: 'العطلات', description: 'Days off. SLA timers skip them.',
    fields: [
      { key: 'date', label: 'Date', labelAr: 'التاريخ', type: 'date', required: true, inList: true },
      { key: 'endDate', label: 'Last day (if several)', labelAr: 'آخر يوم', type: 'date', inList: true },
    ],
  },
  {
    key: 'promo_code', name: 'Promo codes', nameAr: 'رموز الخصم', description: 'Discount codes (applied by billing from Phase 3)',
    fields: [
      { key: 'discountType', label: 'Discount type', type: 'select', required: true, inList: true, options: [{ value: 'PERCENT', label: 'Percentage' }, { value: 'AMOUNT', label: 'Fixed amount (AED)' }] },
      { key: 'value', label: 'Value', type: 'number', required: true, min: 0, inList: true },
      { key: 'validFrom', label: 'Valid from', type: 'date', inList: true },
      { key: 'validTo', label: 'Valid to', type: 'date', inList: true },
      { key: 'maxUses', label: 'Maximum uses', type: 'number', min: 1 },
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
  return ISO2.map((c) => ({ code: c, name: en.of(c) ?? c, nameAr: ar.of(c) ?? undefined }));
}

/**
 * Starter data so the screens are usable. The real activity list (2,500+) and packages come
 * from the free zone and are loaded with CSV import. Islamic holidays depend on moon sighting:
 * add them when they are announced.
 */
export function sampleItems(): Record<string, SampleItem[]> {
  const cat = (code: string, name: string, nameAr: string) => ({ code, name, nameAr });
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
      { code: 'FLEXI-0', name: 'Flexi desk, no visa (sample)', attributes: { licenceType: 'COMMERCIAL', price: 12500, visaQuota: 0, durationMonths: 12 } },
      { code: 'FLEXI-1', name: 'Flexi desk, 1 visa (sample)', attributes: { licenceType: 'COMMERCIAL', price: 14900, visaQuota: 1, durationMonths: 12 } },
      { code: 'OFFICE-3', name: 'Private office, 3 visas (sample)', attributes: { licenceType: 'COMMERCIAL', price: 32000, visaQuota: 3, durationMonths: 12 } },
    ],
    holiday: [
      { code: '2026-COMMEMORATION', name: 'Commemoration Day', nameAr: 'يوم الشهيد', attributes: { date: '2026-12-01' } },
      { code: '2026-NATIONAL', name: 'National Day', nameAr: 'اليوم الوطني', attributes: { date: '2026-12-02', endDate: '2026-12-03' } },
      { code: '2027-NEWYEAR', name: "New Year's Day", nameAr: 'رأس السنة الميلادية', attributes: { date: '2027-01-01' } },
      { code: '2027-COMMEMORATION', name: 'Commemoration Day', nameAr: 'يوم الشهيد', attributes: { date: '2027-12-01' } },
      { code: '2027-NATIONAL', name: 'National Day', nameAr: 'اليوم الوطني', attributes: { date: '2027-12-02', endDate: '2027-12-03' } },
    ],
    promo_code: [{ code: 'WELCOME10', name: 'Welcome discount (sample)', attributes: { discountType: 'PERCENT', value: 10, maxUses: 100 } }],
  };
}
