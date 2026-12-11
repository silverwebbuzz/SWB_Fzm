/**
 * Template rendering: {{ path.to.value }} with optional filters, e.g. {{ request.submittedAt | date }}.
 * Values are HTML-escaped in HTML output, except `blocks.*`: trusted fragments built (and escaped) by the server.
 * There is no code execution: only lookups and the filters below.
 */
export const escapeHtmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export type TemplateContext = Record<string, unknown>;

const TOKEN = /\{\{\s*([a-zA-Z_][\w.]*)\s*((?:\|\s*[a-z]+\s*)*)\}\}/g;

export const FILTERS = ['date', 'datetime', 'upper', 'lower', 'money', 'yesno'] as const;

export function lookup(ctx: TemplateContext, path: string): unknown {
  let cur: unknown = ctx;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function applyFilter(v: unknown, f: string, tz: string): unknown {
  if (v === undefined || v === null || v === '') return v;
  switch (f) {
    case 'date':
    case 'datetime': {
      const d = v instanceof Date ? v : new Date(String(v).length === 10 ? `${v}T00:00:00Z` : String(v));
      if (Number.isNaN(d.getTime())) return v;
      return new Intl.DateTimeFormat('en-GB', { timeZone: String(v).length === 10 ? 'UTC' : tz, day: '2-digit', month: 'short', year: 'numeric', ...(f === 'datetime' ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(d);
    }
    case 'upper': return String(v).toUpperCase();
    case 'lower': return String(v).toLowerCase();
    case 'money': {
      const n = Number(v);
      return Number.isFinite(n) ? `AED ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : v;
    }
    case 'yesno': return v === true || v === 'true' ? 'Yes' : 'No';
    default: return v;
  }
}

function display(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map(display).join(', ');
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') return '';
  return String(v);
}

export function render(template: string, ctx: TemplateContext, opts: { html: boolean; timezone?: string }): { output: string; missing: string[] } {
  const missing = new Set<string>();
  const output = template.replace(TOKEN, (_m, path: string, filterPart: string) => {
    let v = lookup(ctx, path);
    if (v === undefined) missing.add(path);
    for (const f of filterPart.split('|').map((x) => x.trim()).filter(Boolean)) v = applyFilter(v, f, opts.timezone ?? 'Asia/Dubai');
    const s = display(v);
    // blocks.* are HTML fragments the server builds itself (tables of shareholders, the QR code), escaped at source.
    if (opts.html && path.startsWith('blocks.')) return s;
    return opts.html ? escapeHtml(s) : s;
  });
  return { output, missing: [...missing] };
}

/** Every {{ variable }} used in a template, for checking against the variables a service provides. */
export function variablesIn(template: string): string[] {
  return [...new Set([...template.matchAll(TOKEN)].map((m) => m[1]))];
}

/** Wraps a document body in a printable A4 page. Black and white, like the rest of the product. */
/**
 * Wraps a rendered document body in an A4 page. `layout` replaces the built-in header and footer with the
 * tenant's own (already rendered) HTML from Settings → Document layout.
 */
export function documentShell(bodyHtml: string, title: string, tenantName: string, layout: { header?: string; footer?: string } = {}): string {
  const header = layout.header ? `<header class="custom">${layout.header}</header>` : `<header><span class="org">${escapeHtml(tenantName)}</span><span>${escapeHtml(title)}</span></header>`;
  const footer = layout.footer ? `<footer class="custom">${layout.footer}</footer>` : `<footer>${escapeHtml(tenantName)} · generated document</footer>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
@page { size: A4; margin: 22mm 20mm; }
body { font-family: "Helvetica Neue", Arial, "Noto Sans Arabic", sans-serif; color: #000; font-size: 11pt; line-height: 1.5; }
header { border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: baseline; }
header .org { font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
h1, h2, h3 { margin: 0 0 12px; } table { border-collapse: collapse; width: 100%; } td, th { border: 1px solid #000; padding: 6px 8px; text-align: start; }
footer { position: fixed; bottom: 0; left: 0; right: 0; font-size: 8pt; color: #444; border-top: 1px solid #000; padding-top: 4px; }
header.custom { display: block; } footer.custom { color: #000; }
</style></head><body>${header}${bodyHtml}${footer}</body></html>`;
}

/** Plain-text email body → minimal HTML with paragraphs. */
export function textToHtml(text: string): string {
  return text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('\n');
}
