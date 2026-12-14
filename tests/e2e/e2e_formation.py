"""Company formation (9 steps): package, activities, company, shareholders, managers, remarks, terms, review, payment.

Checks the business rules that shape the wizard, the validation of each step, checkout, a bank transfer, and the
company record the back office sees.
"""
import random
import string
from datetime import date, timedelta

from swb_client import Checks, customer, staff

ok = Checks()
s = staff()
c = customer()

PDF = b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'
def upload(name='doc.pdf'):
    st, f = c.upload('/api/portal/files', name, 'application/pdf', PDF)
    assert st == 201, (st, f)
    return f['id']

def step(app_id, key, data, expect=200):
    st, r = c.call('PUT', f'/api/portal/applications/{app_id}/steps/{key}', {'data': data})
    if expect and st != expect:
        print(f'!! step {key} -> {st}: {r}')
    return st, r

tag = ''.join(random.choices(string.ascii_uppercase, k=5))
today = date.today()

# --- business rules for formation: defaults, validation
_, rules = s.call('GET', '/api/tenant/rules', expect=200)
f = rules['rules']['formation']
ok('formation rules have defaults', f['preferredNames'] == 3 and f['allowReservedName'] and 'STANDARD' in f['formationTypes'] and len(f['termsText']) > 20, f)
st, _ = s.call('PATCH', '/api/tenant/rules', {'formation': {'preferredNames': 5}})
ok('rules: more than 3 preferred names refused', st == 400, st)
st, _ = s.call('PATCH', '/api/tenant/rules', {'formation': {'formationTypes': []}})
ok('rules: at least one formation type', st == 400, st)
# Make the special passport page required for this run, to check the rule reaches the wizard.
s.call('PATCH', '/api/tenant/rules', {'formation': {'passportSpecialPageRequired': True}}, expect=200)

# --- catalog and lookups
_, cat = c.call('GET', '/api/portal/catalog', expect=200)
ok('catalog carries the formation rules', cat['rules']['passportSpecialPageRequired'] is True and cat['rules']['preferredNames'] == 3)
pkg = next(p for p in cat['packages'] if p['visaQuota'] > 0)
lf = next(l for l in cat['legalForms'] if l['corporateShareholders'] is not False and (l['maxShareholders'] or 9) >= 2)
_, countries = c.call('GET', '/api/portal/lookups/countries', expect=200)
ae = next(x for x in countries if x['code'] == 'AE')
inn = next(x for x in countries if x['code'] == 'IN')
ok('countries carry dial codes', ae['dialCode'] == '+971' and inn['dialCode'] == '+91', (ae, inn))
_, acts = c.call('GET', '/api/portal/lookups/activities?pageSize=100', expect=200)
usable = [a for a in acts['items'] if not a['notOnline'] and (not pkg['licenceType'] or not a['licenceType'] or a['licenceType'] == pkg['licenceType'])]
ok('activities have their group (division)', any(a['division'] for a in acts['items']))

# --- a new application
_, app = c.call('POST', '/api/portal/applications', {'type': 'STANDARD'}, expect=201)
aid = app['id']
ok('nine steps in the new order', app['steps'] == ['package', 'activities', 'company', 'shareholders', 'managers', 'remarks', 'terms', 'review', 'payment'], app['steps'])

# 1 formation package
st, r = step(aid, 'package', {'formationType': 'STANDARD', 'legalFormId': lf['id'], 'packageId': pkg['id'], 'visasRequested': pkg['visaQuota'] + 1, 'establishmentCard': True, 'addonCodes': []}, expect=None)
ok('package: visas above the quota refused', st == 400 and 'visasRequested' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'package', {'formationType': 'STANDARD', 'legalFormId': lf['id'], 'packageId': pkg['id'], 'visasRequested': 1, 'establishmentCard': False, 'addonCodes': []}, expect=None)
ok('package: visas need the establishment card', st == 400 and 'establishmentCard' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'package', {'formationType': 'STANDARD', 'legalFormId': lf['id'], 'packageId': pkg['id'], 'visasRequested': 1, 'establishmentCard': True, 'addonCodes': []})
ok('package saved', st == 200 and 'package' in r['completed'], r.get('completed'))

# 2 business activities
two = [a['id'] for a in usable[:2]]
biz = {'method': 'GUIDED', 'activityIds': two, 'primaryActivityId': two[0], 'description': 'Trading of general goods and consulting services for regional customers.', 'turnover': 'UP_TO_500K', 'sourceOfFunds': 'PERSONAL_SAVINGS', 'countryIds': [ae['id']]}
st, r = step(aid, 'activities', {**biz, 'primaryActivityId': usable[3]['id'] if len(usable) > 3 else '00000000-0000-0000-0000-000000000000'}, expect=None)
ok('activities: main activity must be one of those chosen', st == 400, st)
st, r = step(aid, 'activities', biz)
ok('activities saved', st == 200, st)

# 3 company information
co = {'useReservedName': False, 'language': 'EN', 'names': [f'Falcon {tag} Trading'], 'translation': 'PHONETIC', 'shareCapital': 50000, 'shareCount': 100, 'officeType': 'FLEXI_DESK', 'email': f'falcon{tag.lower()}@example.com', 'phone': '+971 4 123 4567'}
st, r = step(aid, 'company', co, expect=None)
ok('company: three preferred names needed', st == 400 and 'names.1' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'company', {**co, 'names': [f'Falcon {tag} Trading', f'Falcon {tag} Trading', f'Oryx {tag} Trading']}, expect=None)
ok('company: names must differ', st == 400, st)
st, r = step(aid, 'company', {**co, 'translation': 'OWN'} | {'names': [f'Falcon {tag} Trading', f'Oryx {tag} Trading', f'Gazelle {tag} Trading']}, expect=None)
ok('company: own translation needs the translated name', st == 400 and 'translatedName' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'company', {'useReservedName': True, 'reservedName': f'Reserved {tag} Trading', **{k: co[k] for k in ('shareCapital', 'shareCount', 'officeType', 'email', 'phone')}}, expect=None)
ok('company: reserved name needs the reservation document', st == 400 and 'reservationFileId' in r.get('fieldErrors', {}), r)
co['names'] = [f'Falcon {tag} Trading', f'Oryx {tag} Trading', f'Gazelle {tag} Trading']
st, r = step(aid, 'company', co)
ok('company saved', st == 200, st)

# 4 shareholders
def person(key, first, roles, share=None, **extra):
    p = {
        'key': key, 'kind': 'INDIVIDUAL', 'roles': roles, 'firstName': first, 'lastName': f'Tester{tag}', 'countryId': inn['id'], 'placeOfBirthId': inn['id'],
        'dateOfBirth': '1985-04-12', 'passportNumber': f'P{random.randint(1000000, 9999999)}', 'passportCountryId': inn['id'], 'passportIssuePlace': 'Mumbai',
        'passportIssueDate': (today - timedelta(days=700)).isoformat(), 'passportExpiry': (today + timedelta(days=2000)).isoformat(),
        'email': f'{first.lower()}.{tag.lower()}@example.com', 'phone': '+91 98200 12345', 'address': '12 Marine Drive', 'addressCountryId': inn['id'], 'city': 'Mumbai',
        'visitedUae': True, 'hasResidenceVisa': False, 'insideUae': False, 'passportFileId': upload('passport.pdf'),
    }
    if share is not None:
        p['sharePercent'] = share
    p.update(extra)
    return p

asha = person('ashakey001', 'Asha', ['SHAREHOLDER'], 60)
ravi = person('ravikey002', 'Ravi', ['SHAREHOLDER'], 40)
st, r = step(aid, 'shareholders', {'people': [asha, ravi]}, expect=None)
fe = r.get('fieldErrors', {}) if isinstance(r, dict) else {}
ok('shareholders: special page required by the rule', st == 400 and 'people.0.passportSpecialFileId' in fe, fe)
for p in (asha, ravi):
    p['passportSpecialFileId'] = upload('special.pdf')
st, r = step(aid, 'shareholders', {'people': [asha, {**ravi, 'sharePercent': 30}]}, expect=None)
ok('shareholders: shares must add up to 100%', st == 400 and 'shares' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'shareholders', {'people': [asha, {**ravi, 'passportIssueDate': (today + timedelta(days=3)).isoformat()}]}, expect=None)
ok('shareholders: passport issue date cannot be in the future', st == 400 and 'people.1.passportIssueDate' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'shareholders', {'people': [asha, {**ravi, 'fullNameAr': 'Ravi'}]}, expect=None)
ok('shareholders: Arabic name must be in Arabic letters', st == 400 and 'people.1.fullNameAr' in r.get('fieldErrors', {}), r)
st, r = step(aid, 'shareholders', {'people': [asha, {**ravi, 'email': asha['email']}]}, expect=None)
ok('shareholders: each person needs their own email', st == 400, st)
asha['fullNameAr'] = 'آشا تيستر'
st, r = step(aid, 'shareholders', {'people': [asha, ravi]})
ok('shareholders saved', st == 200, st)

# 5 managers and directors
st, r = step(aid, 'managers', {'people': [{**asha, 'roles': ['SHAREHOLDER', 'DIRECTOR']}, ravi]}, expect=None)
fe = r.get('fieldErrors', {})
ok('managers: manager, UBO of 25%+ holders required', st == 400 and 'manager' in fe and 'people.0.roles' in fe, fe)
omar = person('omarkey003', 'Omar', ['MANAGER'], passportSpecialFileId=upload('special.pdf'))
team = [{**asha, 'roles': ['SHAREHOLDER', 'DIRECTOR', 'UBO']}, {**ravi, 'roles': ['SHAREHOLDER', 'UBO']}, omar]
st, r = step(aid, 'managers', {'people': team})
ok('managers saved (new manager added in this step)', st == 200, st)

# 6 remarks, 7 terms
st, r = step(aid, 'remarks', {'hasRemarks': True}, expect=None)
ok('remarks: text needed when there are remarks', st == 400, st)
step(aid, 'remarks', {'hasRemarks': True, 'text': 'Please issue the licence before the end of the month.'})
st, r = step(aid, 'terms', {}, expect=None)
ok('terms must be accepted', st == 400, st)
st, r = step(aid, 'terms', {'accepted': True})
ok('terms accepted', st == 200, st)

# 8 review, checkout
st, r = step(aid, 'review', {})
ok('review saved', st == 200 and all(k in r['completed'] for k in ['package', 'activities', 'company', 'shareholders', 'managers', 'remarks', 'terms', 'review']), r.get('completed'))
_, mine = c.call('GET', '/api/portal/applications', expect=200)
row = next(x for x in mine if x['id'] == aid)
ok('list shows the first preferred name', row['name'] == co['names'][0], row['name'])
st, r = c.call('POST', f'/api/portal/applications/{aid}/checkout')
ok('checkout issues the invoice', st == 200 and r['status'] == 'AWAITING_PAYMENT' and r['invoice'] and r['invoice']['total'] > 0, (st, r if st != 200 else r['status']))

# 9 payment: bank transfer submits the application
st, r = c.call('POST', f'/api/portal/applications/{aid}/pay', {'method': 'BANK_TRANSFER', 'proofFileId': upload('transfer.pdf'), 'reference': f'TT{tag}'})
app = r['application'] if st == 200 else {}
ok('bank transfer submits the application', st == 200 and app.get('status') == 'SUBMITTED' and app.get('companyId'), (st, app.get('status')))

# --- the back office sees every answer on the company
if app.get('companyId'):
    _, comp = s.call('GET', f"/api/companies/{app['companyId']}", expect=200)
    ok('company name is the first preferred name', comp['name'] == co['names'][0], comp['name'])
    ok('naming kept (language, names, translation)', comp.get('naming') and comp['naming'].get('language') == 'EN' and comp['naming'].get('translation') == 'PHONETIC', comp.get('naming'))
    ok('remarks kept', 'end of the month' in (comp.get('remarks') or ''), comp.get('remarks'))
    ok('formation type and office on the company', comp['formationType'] == 'STANDARD' and comp['officeType'] == 'FLEXI_DESK', (comp['formationType'], comp['officeType']))
    pa = next((p for p in comp['people'] if p.get('firstName') == 'Asha'), None)
    ok('person details kept (birth place, passport issue, address, immigration)', pa and pa.get('placeOfBirth') and pa.get('passportCountry') and pa['details'].get('passportIssuePlace') == 'Mumbai' and pa['details'].get('city') == 'Mumbai' and pa['details'].get('visitedUae') is True, pa and pa.get('details'))
    ok('special passport page kept', pa and pa['files'].get('passportSpecial'), pa and pa.get('files'))
    ok('manager, directors and UBOs recorded', any('MANAGER' in p['roles'] for p in comp['people']) and sum('UBO' in p['roles'] for p in comp['people']) == 2)

    # Known people: the customer's companies offer these people for the next application.
    _, known = c.call('GET', '/api/portal/people/known', expect=200)
    ok('known people include the new shareholders (no files)', any(k.get('firstName') == 'Asha' and k.get('lastName') == f'Tester{tag}' for k in known) and all('passportFileId' not in k for k in known))

# --- put the rule back
s.call('PATCH', '/api/tenant/rules', {'formation': {'passportSpecialPageRequired': False}}, expect=200)
ok.done()
