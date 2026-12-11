import { render, variablesIn } from './render';

const ctx = { request: { number: 'REQ-1', submittedAt: '2027-01-04T10:00:00.000Z' }, data: { name: '<b>Acme</b>', fee: 1500, ok: true, list: ['a', 'b'] }, tenant: { name: 'SWB' } };

describe('render', () => {
  it('substitutes values and escapes HTML', () => {
    const r = render('<p>{{ request.number }} {{data.name}}</p>', ctx, { html: true });
    expect(r.output).toBe('<p>REQ-1 &lt;b&gt;Acme&lt;/b&gt;</p>');
    expect(r.missing).toEqual([]);
  });
  it('applies filters', () => {
    expect(render('{{ data.fee | money }} {{ data.ok | yesno }} {{ tenant.name | upper | lower }}', ctx, { html: false }).output).toBe('AED 1,500.00 Yes swb');
    expect(render('{{ request.submittedAt | date }}', ctx, { html: false }).output).toBe('04 Jan 2027');
    expect(render('{{ data.list }}', ctx, { html: false }).output).toBe('a, b');
  });
  it('reports missing variables and never walks the prototype chain', () => {
    const r = render('{{ data.nope }}{{ data.constructor }}{{ request.__proto__ }}', ctx, { html: false });
    expect(r.output).toBe('');
    expect(r.missing).toEqual(['data.nope', 'data.constructor', 'request.__proto__']);
  });
  it('lists variables', () => {
    expect(variablesIn('{{a.b}} {{ a.b | upper }} {{c}}')).toEqual(['a.b', 'c']);
  });

  it('keeps server-built blocks as HTML but escapes everything else', () => {
    const ctx = { blocks: { table: '<table><tr><td>A</td></tr></table>' }, data: { name: '<b>x</b>' } };
    expect(render('{{ blocks.table }}{{ data.name }}', ctx, { html: true }).output).toBe('<table><tr><td>A</td></tr></table>&lt;b&gt;x&lt;/b&gt;');
    expect(render('{{ blocks.table }}', ctx, { html: false }).output).toBe('<table><tr><td>A</td></tr></table>');
  });
});
