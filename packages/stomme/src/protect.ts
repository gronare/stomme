// Reversed by code point and encoded as UTF-8, so a number typed with an en dash or an address with an emoji in its subject encodes instead of making btoa throw.
export function encodeContact(value: string): string {
  const reversed = Array.from(value || '').reverse().join('');
  return btoa(Array.from(new TextEncoder().encode(reversed), (b) => String.fromCharCode(b)).join(''));
}

export function maskContact(value: string): string {
  return (value || '').replace(/[\p{L}\p{N}]/gu, '•');
}

// Scripts, styles and comments match first and pass through whole, so an anchor inside one is never rewritten.
const ANCHOR = /<(script|style|textarea)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->|<a\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/a\s*>/gi;
const ATTRIBUTE = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
const CONTACT_HREF = /^\s*(mailto|tel):([\s\S]*)$/i;
const EMAIL = /[\p{L}\p{N}.!#$%*+/=?^_`{|}~-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const PHONE = /\+?\(?\d[\d\s()./\u2010-\u2015-]*\d/g;
const NAMED: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', commat: '@', period: '.', colon: ':', nbsp: '\u00a0' };

const codePoint = (ref: string) => {
  const n = /^x/i.test(ref) ? parseInt(ref.slice(1), 16) : parseInt(ref, 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
};
const decodeEntities = (s: string) =>
  s.replace(/&(?:#(x[0-9a-f]+|\d+)|([a-z]+));/gi, (m, ref, name) => (ref ? codePoint(ref) : NAMED[name] ?? m));
const escapeText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, '&quot;');
// Text keeps its markup-bearing and unknown entities as written, so what is not masked is emitted unchanged in meaning.
const decodeText = (s: string) => s.replace(/&[#\w]+;/g, (m) => (/[&<>]/.test(decodeEntities(m)) ? m : decodeEntities(m)));
const digits = (s: string) => s.replace(/\D/g, '');

// The spans of `text` that give the contact away: any e-mail address, the given literals, and in a tel: link a number ending like the one it dials.
function secretSpans(text: string, kind: string, target: string, literals: string[]): [number, number][] {
  const spans: [number, number][] = [];
  const add = (value: string, index: number) => spans.push([index, index + value.length]);
  for (const literal of literals) {
    for (let i = literal ? text.indexOf(literal) : -1; i !== -1; i = text.indexOf(literal, i + literal.length)) add(literal, i);
  }
  for (const m of text.matchAll(EMAIL)) add(m[0], m.index);
  const tail = kind === 'tel' ? digits(target.split(/[;?]/)[0]).slice(-6) : '';
  if (tail) for (const m of text.matchAll(PHONE)) if (digits(m[0]).includes(tail)) add(m[0], m.index);
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: [number, number][] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] < last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push(span);
  }
  return merged;
}

function protectAnchor(raw: string, attributes: string, inner: string, reveal: string, literals: string[]): string {
  const attrs = [...attributes.matchAll(ATTRIBUTE)].map((m) => ({ raw: m[0], name: m[1].toLowerCase(), value: decodeEntities(m[2] ?? m[3] ?? m[4] ?? '') }));
  const contact = attrs.find((a) => a.name === 'href')?.value.match(CONTACT_HREF);
  if (!contact) return raw;
  const kind = contact[1].toLowerCase();
  const target = contact[2].trim();
  const spansOf = (text: string) => secretSpans(text, kind, target, literals);

  let masked = false;
  const body = inner.replace(/<[^>]*>|[^<]+/g, (piece) => {
    if (piece.startsWith('<')) return piece;
    const text = decodeText(piece);
    const spans = secretSpans(text, kind, target, literals.map(escapeText));
    if (!spans.length) return piece;
    masked = true;
    let out = '';
    let at = 0;
    for (const [from, to] of spans) {
      const secret = decodeEntities(text.slice(from, to));
      out += `${text.slice(at, from)}<span class="js-contact-val" data-d="${encodeContact(secret)}">${escapeText(maskContact(secret))}</span>`;
      at = to;
    }
    return out + text.slice(at);
  });

  const out: string[] = [];
  let classed = false;
  let labelled = false;
  for (const a of attrs) {
    if (a.name === 'href') out.push('href="#"', `data-k="${kind}"`, `data-t="${encodeContact(target)}"`);
    else if (a.name === 'class') { classed = true; out.push(`class="${escapeAttr(`${a.value} js-contact`.trim())}"`); }
    else if (spansOf(a.value).length) out.push(`data-c-${a.name}="${encodeContact(a.value)}"`);
    else { if (a.name === 'aria-label') labelled = true; out.push(a.raw); }
  }
  if (!classed) out.push('class="js-contact"');
  if (masked && !labelled) out.push(`aria-label="${escapeAttr(reveal)}"`, 'data-r');
  return `<a ${out.join(' ')}>${body}</a>`;
}

// Rewrites every mailto: and tel: link in rendered HTML to the form the page script in src/entrypoints.mjs rebuilds; everything else comes back byte for byte.
export function protectLinks(html: string, reveal = '', literals: string[] = []): string {
  return html.replace(ANCHOR, (raw, _skipped, attributes, inner) =>
    attributes === undefined ? raw : protectAnchor(raw, attributes, inner, reveal, literals));
}
