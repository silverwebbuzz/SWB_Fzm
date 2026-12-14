"""Small HTTP client for end-to-end checks against the local stack (docker compose up).

Signs in through Keycloak like a browser, keeps cookies, and calls the API directly on :4100 with the
x-forwarded-host header of the app (admin :3100 or portal :3200) so the API resolves tenant and session.
"""
import html
import http.cookiejar
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

API = 'http://localhost:4100'


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


class Client:
    def __init__(self, app_host):
        self.app_host = app_host  # localhost:3100 (back office) or localhost:3200 (portal)
        self.jar = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar), NoRedirect)

    def raw(self, method, url, data=None, headers=None, ctype=None):
        h = dict(headers or {})
        body = None
        if data is not None:
            if ctype == 'form':
                body = urllib.parse.urlencode(data).encode()
                h['content-type'] = 'application/x-www-form-urlencoded'
            elif isinstance(data, (bytes, bytearray)):
                body = data
            else:
                body = json.dumps(data).encode()
                h['content-type'] = 'application/json'
        req = urllib.request.Request(url, data=body, method=method, headers=h)
        try:
            r = self.op.open(req, timeout=90)
            return r.status, dict(r.headers), r.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def call(self, method, path, data=None, expect=None, headers=None):
        h = {'x-forwarded-host': self.app_host, 'x-swb-csrf': '1'}
        h.update(headers or {})
        st, _, body = self.raw(method, API + path, data, h)
        try:
            js = json.loads(body) if body else None
        except ValueError:
            js = body.decode(errors='replace')[:400]
        if expect and st != expect:
            print(f'!! {method} {path} -> {st}: {json.dumps(js)[:1500] if not isinstance(js, str) else js}')
            sys.exit(1)
        return st, js

    def _follow(self, url, limit=10):
        """Follows redirects by hand; requests to the app hosts go to the API with the forwarded host."""
        for _ in range(limit):
            u = urllib.parse.urlparse(url)
            if u.netloc in ('localhost:3100', 'localhost:3200'):
                st, hd, body = self.raw('GET', API + u.path + ('?' + u.query if u.query else ''), headers={'x-forwarded-host': u.netloc})
            else:
                st, hd, body = self.raw('GET', url)
            for c in self.jar:
                c.secure = False  # Keycloak marks cookies Secure; the local stack is plain http
            if st in (301, 302, 303, 307, 308):
                url = urllib.parse.urljoin(url, hd['Location'])
                continue
            return st, url, body
        raise RuntimeError('too many redirects')

    def login(self, login_path, user, password):
        st, hd, _ = self.raw('GET', API + login_path, headers={'x-forwarded-host': self.app_host})
        assert st in (302, 303), f'login start -> {st}'
        st, url, body = self._follow(hd['Location'])
        page = body.decode(errors='replace')
        m = re.search(r'<form[^>]*id="kc-form-login"[^>]*action="([^"]+)"', page)
        assert m, 'Keycloak login form not found'
        action = html.unescape(m.group(1))
        st, hd, body = self.raw('POST', action, {'username': user, 'password': password, 'credentialId': ''}, ctype='form')
        for c in self.jar:
            c.secure = False
        assert st in (302, 303), f'Keycloak rejected the sign-in ({st}): {body[:300]!r}'
        st, url, _ = self._follow(urllib.parse.urljoin(action, hd['Location']))
        return url

    def upload(self, path, name, mime, content):
        boundary = '----swbe2e'
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{name}"\r\nContent-Type: {mime}\r\n\r\n').encode() + content + f'\r\n--{boundary}--\r\n'.encode()
        st, _, out = self.raw('POST', API + path, body, {'x-forwarded-host': self.app_host, 'x-swb-csrf': '1', 'content-type': f'multipart/form-data; boundary={boundary}'})
        return st, json.loads(out) if out else None


def staff():
    s = Client('localhost:3100')
    s.login('/api/auth/login?returnTo=/', 'admin@swb.local', 'Admin@12345')
    return s


def customer():
    c = Client('localhost:3200')
    c.login('/api/portal/auth/login?returnTo=/', 'customer@swb.local', 'Customer@12345')
    return c


class Checks:
    def __init__(self):
        self.failed = 0

    def __call__(self, label, cond, detail=''):
        if not cond:
            self.failed += 1
        print(('PASS ' if cond else 'FAIL ') + label + (f'  [{detail}]' if detail and not cond else ''))
        return cond

    def done(self):
        print('ALL PASS' if not self.failed else f'{self.failed} FAILED')
        sys.exit(1 if self.failed else 0)
