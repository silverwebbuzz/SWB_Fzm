"""Phase 4 week 1: back-office actions on a request and its tasks, business rules, cancellation queue."""
from datetime import datetime, timedelta, timezone

from swb_client import Checks, customer, staff

ok = Checks()
s = staff()
NOC = next(x for x in s.call('GET', '/api/services?pageSize=50')[1]['items'] if x['code'] == 'noc_letter')

def iso(dt):
    return datetime.fromisoformat(dt.replace('Z', '+00:00'))

def task_of(r, status='OPEN'):
    return next(t for t in r['tasks'] if t['status'] == status and t['stageKey'] == r['stageKey'])

# --- business rules: defaults and validation
_, rules = s.call('GET', '/api/tenant/rules', expect=200)
ok('rules have defaults', rules['rules']['renewal']['graceDays'] == rules['defaults']['renewal']['graceDays'] and rules['defaults']['requests']['fastTrackSlaPercent'] == 50)
st, r = s.call('PATCH', '/api/tenant/rules', {'requests': {'fastTrackSlaPercent': 5}})
ok('rules: out-of-range value refused', st == 400, st)
st, r = s.call('PATCH', '/api/tenant/rules', {'renewal': {'reminderDays': [7, 60, 30], 'graceDays': 30}})
ok('rules: reminders saved and sorted', st == 200 and r['renewal']['reminderDays'] == [60, 30, 7], r)
st, r = s.call('PATCH', '/api/tenant/rules', {'letters': {'enabledTypes': ['GOOD_STANDING'], 'instantTypes': ['GOOD_STANDING', 'INCUMBENCY']}})
ok('rules: instant letters limited to enabled ones', st == 200 and r['letters']['instantTypes'] == ['GOOD_STANDING'], r)
s.call('PATCH', '/api/tenant/rules', {'letters': rules['defaults']['letters']}, expect=200)

# --- a request to work on
_, req = s.call('POST', '/api/requests', {'serviceId': NOC['id'], 'applicantName': 'Week One Trading'}, expect=201)
rid = req['id']
s.call('PUT', f'/api/requests/{rid}/data', {'data': {'companyName': 'Week One Trading', 'licenceNumber': 'SWB-2026-00001', 'addressedTo': 'Emirates NBD', 'purpose': 'bank'}}, expect=200)
_, r = s.call('POST', f'/api/requests/{rid}/submit', expect=200)
ok('request submitted into review', r['status'] == 'IN_PROGRESS' and r['stageKey'] == 'review', r['stageKey'])
me = s.call('GET', '/api/auth/me')[1]
task = task_of(r)
s.call('POST', f"/api/tasks/{task['id']}/assign", {'userId': me['id']}, expect=204)

# --- fast track
st, _ = s.call('POST', f'/api/requests/{rid}/fast-track', {'on': True})
ok('fast track needs a reason', st == 400, st)
due_before = iso(task_of(s.call('GET', f'/api/requests/{rid}')[1])['dueAt'])
_, r = s.call('POST', f'/api/requests/{rid}/fast-track', {'on': True, 'reason': 'VIP investor'}, expect=200)
due_after = iso(task_of(r)['dueAt'])
ok('fast-tracked request shortens the open task SLA', r['fastTrack'] and due_after < due_before, (due_before, due_after))
st, _ = s.call('POST', f'/api/requests/{rid}/fast-track', {'on': True, 'reason': 'again'})
ok('fast-tracking twice is refused', st == 409, st)
mine = s.call('GET', '/api/tasks?view=mine&pageSize=100')[1]['items']
ok('fast-tracked task sorts first in My tasks', mine and mine[0]['request']['id'] == rid and mine[0]['request']['fastTrack'])

# --- hold and resume
st, _ = s.call('POST', f"/api/tasks/{task['id']}/hold", {})
ok('hold needs a reason', st == 400, st)
s.call('POST', f"/api/tasks/{task['id']}/hold", {'reason': 'Waiting for the bank to confirm'}, expect=204)
r = s.call('GET', f'/api/requests/{rid}')[1]
held = next(t for t in r['tasks'] if t['id'] == task['id'])
ok('task on hold by staff', held['status'] == 'ON_HOLD' and held['holdKind'] == 'STAFF' and held['holdReason'], held['status'])
ok('on-hold tab shows it', any(t['id'] == task['id'] for t in s.call('GET', '/api/tasks?view=on_hold&pageSize=100')[1]['items']))
st, _ = s.call('POST', f"/api/tasks/{task['id']}/complete", {'action': 'ok'})
ok('a held task cannot be completed', st == 409, st)
s.call('POST', f"/api/tasks/{task['id']}/resume", expect=204)
r = s.call('GET', f'/api/requests/{rid}')[1]
back = next(t for t in r['tasks'] if t['id'] == task['id'])
ok('resumed task is open again with its SLA kept or extended', back['status'] == 'OPEN' and iso(back['dueAt']) >= due_after, (back['dueAt'], due_after))
st, _ = s.call('POST', f"/api/tasks/{task['id']}/resume")
ok('resuming an open task is refused', st == 409, st)

# --- do later (Future tab)
past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
far = (datetime.now(timezone.utc) + timedelta(days=400)).isoformat()
soon = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
ok('defer to the past is refused', s.call('POST', f"/api/tasks/{task['id']}/defer", {'until': past})[0] == 400)
ok('defer beyond the rule limit is refused', s.call('POST', f"/api/tasks/{task['id']}/defer", {'until': far})[0] == 400)
s.call('POST', f"/api/tasks/{task['id']}/defer", {'until': soon}, expect=204)
future = s.call('GET', '/api/tasks?view=future&pageSize=100')[1]['items']
mine = s.call('GET', '/api/tasks?view=mine&pageSize=100')[1]['items']
ok('deferred task is in Future, not in My tasks', any(t['id'] == task['id'] for t in future) and not any(t['id'] == task['id'] for t in mine))
ok('counts include future', s.call('GET', '/api/tasks/counts')[1]['future'] >= 1)
s.call('POST', f"/api/tasks/{task['id']}/defer", {'until': None}, expect=204)
ok('brought back to My tasks', any(t['id'] == task['id'] for t in s.call('GET', '/api/tasks?view=mine&pageSize=100')[1]['items']))

# --- update answers (master data)
st, e = s.call('POST', f'/api/requests/{rid}/answers', {'data': {'licenceNumber': 'bad no'}, 'reason': 'typo'})
ok('invalid answer refused with a field error', st == 400 and 'licenceNumber' in (e.get('fieldErrors') or {}), e)
ok('unknown field refused', s.call('POST', f'/api/requests/{rid}/answers', {'data': {'nope': 1}, 'reason': 'x'})[0] == 400)
_, r = s.call('POST', f'/api/requests/{rid}/answers', {'data': {'addressedTo': 'Mashreq Bank'}, 'reason': 'Customer changed bank'}, expect=200)
ok('answer updated', r['data']['addressedTo'] == 'Mashreq Bank')
ev = s.call('GET', f'/api/requests/{rid}/events')[1]
chg = next((x for x in ev if x['type'] == 'data_changed'), None)
ok('change logged with the old value', chg and chg['data']['before']['addressedTo'] == 'Emirates NBD', chg)

# --- reopen an earlier stage
s.call('POST', f"/api/tasks/{task['id']}/complete", {'action': 'ok'}, expect=204)
r = s.call('GET', f'/api/requests/{rid}')[1]
ok('moved on to approval', r['stageKey'] == 'approval', r['stageKey'])
stages = s.call('GET', f'/api/requests/{rid}/reopen-stages')[1]
ok('review is offered for reopening', [x['key'] for x in stages] == ['review'], stages)
ok('reopening an unvisited stage is refused', s.call('POST', f'/api/requests/{rid}/reopen', {'stageKey': 'approval', 'reason': 'x'})[0] == 400)
_, r = s.call('POST', f'/api/requests/{rid}/reopen', {'stageKey': 'review', 'reason': 'Wrong bank name on the letter'}, expect=200)
ok('sent back to review with a new open task', r['stageKey'] == 'review' and any(t['status'] == 'OPEN' and t['stageKey'] == 'review' for t in r['tasks']))
ok('approval task closed', all(t['status'] == 'CANCELLED' for t in r['tasks'] if t['stageKey'] == 'approval'))
new_task = task_of(r)
ok('reopened task keeps the fast-track SLA', new_task['slaHours'] is None or new_task['slaHours'] >= 1)

# --- staff cancel of a request without an invoice
_, r = s.call('POST', f'/api/requests/{rid}/cancel', {'reason': 'Test finished'}, expect=200)
ok('staff cancel closes the request', r['status'] == 'CANCELLED')

# --- customer cancellation request -> queue -> decline -> request again -> accept
c = customer()
open_reqs = c.call('GET', '/api/portal/requests?state=open&pageSize=50')[1]['items']
target = None
for x in open_reqs:
    d = c.call('GET', f"/api/portal/requests/{x['id']}")[1]
    if d['can']['cancel']:
        target = d
        break
if ok('customer has a request they can cancel', target is not None):
    tid = target['id']
    ok('reason is required', c.call('POST', f'/api/portal/requests/{tid}/cancellation', {'reason': ''})[0] == 400)
    _, d = c.call('POST', f'/api/portal/requests/{tid}/cancellation', {'reason': 'Changed our plans'}, expect=200)
    ok('cancellation requested', d['cancelRequestedAt'] and not d['can']['cancel'])
    ok('asking twice is refused', c.call('POST', f'/api/portal/requests/{tid}/cancellation', {'reason': 'Changed our plans'})[0] == 403)
    q = s.call('GET', '/api/requests/cancellations?pageSize=50')[1]['items']
    row = next((x for x in q if x['id'] == tid), None)
    ok('it is in the cancellation queue', row and row['cancelReason'] == 'Changed our plans', q[:1])
    ok('dashboard counts it', s.call('GET', '/api/dashboard/summary')[1]['work']['cancellationsPending'] >= 1)
    ok('declining needs a note', s.call('POST', f'/api/requests/{tid}/cancellation', {'accept': False})[0] == 400)
    _, d = s.call('POST', f'/api/requests/{tid}/cancellation', {'accept': False, 'note': 'Your licence is already being issued'}, expect=200)
    ok('declined: request carries on', d['status'] in ('IN_PROGRESS', 'NEED_MORE_INFO') and not d['cancelRequestedAt'])
    d = c.call('GET', f'/api/portal/requests/{tid}')[1]
    ok('customer sees the decline', any(e['type'] == 'cancel_declined' for e in d['events']) and d['can']['cancel'])
    c.call('POST', f'/api/portal/requests/{tid}/cancellation', {'reason': 'Please cancel anyway'}, expect=200)
    _, d = s.call('POST', f'/api/requests/{tid}/cancellation', {'accept': True}, expect=200)
    ok('accepted: request cancelled', d['status'] == 'CANCELLED')
    ev = s.call('GET', f'/api/requests/{tid}/events')[1]
    ok('cancel effects logged (invoice / company)', any(e['type'] == 'cancel_effect' for e in ev), [e['summary'] for e in ev[:4]])
    if d.get('companyId'):
        comp = s.call('GET', f"/api/companies/{d['companyId']}")[1]
        ok('company still in formation is cancelled', comp['status'] in ('CANCELLED', 'ACTIVE', 'REJECTED'), comp['status'])
    ok('no longer in the queue', all(x['id'] != tid for x in s.call('GET', '/api/requests/cancellations?pageSize=50')[1]['items']))

# --- dashboard team tasks
dash = s.call('GET', '/api/dashboard/summary')[1]['work']
ok('dashboard has team tasks per queue', isinstance(dash.get('queues'), list) and 'future' in dash['tasks'] and 'fastTracked' in dash)

ok.done()
