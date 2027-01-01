#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, rmSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STARTER = resolve(HERE, '../../../starter');
const DIST = resolve(STARTER, 'dist');

const results = [];
const check = (ok, name, detail = '') => { results.push([!!ok, name]); console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `\n    ${detail}`}`); };

const OWNED = ['src/site.config.ts', 'src/content/contact/contact.md', 'src/content/navigation/nav.md', 'src/content/footer/footer.md', 'src/content/thanks/thanks.md', 'public/admin/config.yml', 'public/admin/index.html', 'public/admin/stomme-editor.js'];
const saved = new Map(OWNED.map((f) => [f, readFileSync(resolve(STARTER, f), 'utf8')]));
const added = ['src/content/pages/mail.md', 'src/content/services/mail-service.md', 'src/content/services/hero-service.md', 'src/content/pages/for-sale.md', 'src/content/pages/news.md'];
for (const f of added) if (existsSync(resolve(STARTER, f))) throw new Error(`${f} already exists in the starter; refusing to overwrite it`);

const put = (rel, body) => { mkdirSync(dirname(resolve(STARTER, rel)), { recursive: true }); writeFileSync(resolve(STARTER, rel), body); };
const walk = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : [p]; });

// One address per surface, so a leak names the component it came through.
const mail = (who) => `${who}@secret.test`;
const cta = (who, key = 'cta', pad = '    ') => `${pad}${key}:\n${pad}  label: "Write to ${mail(who)}"\n${pad}  link:\n${pad}    url: "mailto:${mail(who)}"\n`;

const MAIL = `---
title: "Mail"
published: true
seo:
  title: "Mail"
  description: "Every way content can carry an address."
blocks:
  - type: hero
    heading: "Hero"
${cta('hero')}${cta('hero2', 'cta2')}  - type: ctaBox
    heading: "Box"
${cta('box')}${cta('box2', 'cta2')}  - type: ctaPanel
    heading: "Panel"
    label: "${mail('legacy')}"
    href: "mailto:${mail('legacy')}"
  - type: featureGrid
    heading: "Cards"
    items:
      - title: "Card"
        body: "The body."
${cta('card', 'cta', '        ')}  - type: faq
    asideHeading: "Aside"
${cta('faq', 'asideCta')}  - type: factList
    items:
      - label: "Mail"
        value: "[${mail('fact')}](mailto:${mail('fact')})"
  - type: prose
    body: |
      A [${mail('link')}](mailto:${mail('link')}), a [named one](mailto:${mail('named')}?subject=Hello), a bare ${mail('bare')},
      <a href="mailto:${mail('raw')}">raw</a> and a [070-765 43 21](tel:+46707654321).
  - type: team
    heading: "Team"
    items:
      - name: "Ada"
        email: "${mail('team')}"
        phone: "070-876 54 32"
  - type: contactForm
    heading: "Form"
---
`;

const PLAIN = ['hero', 'hero2', 'box', 'box2', 'legacy', 'card', 'faq', 'fact', 'link', 'bare', 'raw', 'team', 'nav', 'footer', 'thanks', 'service', 'body', 'boat', 'post', 'office'];
const NUMBERS = ['+46707654321', '765 43 21', '0708765432', '876 54 32', '+46709998877', '999 88 77'];

function seed(protect) {
  put('src/site.config.ts', saved.get('src/site.config.ts')
    .replace('export const listings: Listing[] = [];', "export const listings: Listing[] = [{ id: 'stock', route: '/for-sale', label: 'For sale', preset: 'catalog' }, { id: 'updates', route: '/news', label: 'Updates', preset: 'article' }];"));
  put('src/content/contact/contact.md', `---\nphone: "070-999 88 77"\nphoneE164: "+46709998877"\nemail: "${mail('office')}"\naddress:\n  city: "Karlstad"\n${protect ? 'protectContact: true\n' : ''}---\n`);
  put('src/content/navigation/nav.md', `---\nshowWordmark: true\nitems:\n  - label: Home\n    link:\n      page: /\n${cta('nav', 'cta', '')}---\n`);
  put('src/content/footer/footer.md', `---\nshowContact: true\nshowLinks: true\nlinks:\n  - label: "${mail('footer')}"\n    link:\n      url: "mailto:${mail('footer')}"\n---\n`);
  put('src/content/thanks/thanks.md', `---\nheading: Thanks\nmessage: Sent.\nshowContact: true\n${cta('thanks', 'button', '')}---\n`);
  put('src/content/pages/mail.md', MAIL);
  put('src/content/services/mail-service.md', `---\ntitle: "Mail service"\nnavLabel: "Mail"\nsummary: "S"\n---\nWrite to ${mail('body')}.\n`);
  put('src/content/services/hero-service.md', `---\ntitle: "Hero service"\nnavLabel: "Hero"\nsummary: "S"\nhero:\n${cta('service', 'cta', '  ')}blocks:\n  - type: prose\n    body: "Text."\n---\n`);
  put('src/content/stock/the-boat.md', `---\ntitle: "The boat"\nprice: "1"\n---\nAsk ${mail('boat')}.\n`);
  put('src/content/updates/hours.md', `---\ntitle: "Hours"\ndate: 2026-03-01\n---\nAsk ${mail('post')}.\n`);
}

function build(protect) {
  seed(protect);
  for (const d of ['dist', '.astro', 'node_modules/.astro']) rmSync(resolve(STARTER, d), { recursive: true, force: true });
  const r = spawnSync('pnpm', ['run', 'build:static'], { cwd: STARTER, encoding: 'utf8', env: { ...process.env, STOMME_SLOTS_DIR: '' } });
  check(r.status === 0, `the starter builds with the contact details ${protect ? 'hidden' : 'shown'}`, `${r.stdout}${r.stderr}`.slice(-3000));
  return r.status === 0 ? walk(DIST).filter((f) => !/\.(png|jpe?g|webp|avif|woff2?|ico)$/.test(f)).map((f) => [relative(DIST, f), readFileSync(f, 'utf8')]) : [];
}

const htmlOf = (files) => files.filter(([f]) => f.endsWith('.html')).map(([, s]) => s).join('\n');

try {
  const off = build(false);
  const offHtml = htmlOf(off);
  const absent = PLAIN.filter((who) => !offHtml.includes(`mailto:${mail(who)}`));
  check(absent.length === 0, `shown: each of the ${PLAIN.length} surfaces really renders its address, so a hidden one below is not just a missing one`, absent.join(', '));
  check(!/js-contact|data-k="/.test(offHtml), 'shown: no link carries any of the hiding markup');
  for (const markup of [
    `<a href="mailto:${mail('hero')}" class="btn">Write to ${mail('hero')}</a>`,
    `<a href="mailto:${mail('faq')}" class="btn">Write to ${mail('faq')}</a>`,
    `<a href="mailto:${mail('link')}">${mail('link')}</a>`,
    `<li><a href="mailto:${mail('team')}">${mail('team')}</a></li>`,
    `<a class="footer-link" href="mailto:${mail('office')}">${mail('office')}</a>`,
  ]) check(offHtml.includes(markup), `shown: the markup is the plain link it always was — ${markup.slice(0, 60)}`);
  check(offHtml.includes(`"email":"${mail('office')}"`), 'shown: the home page JSON-LD names the address');

  const on = build(true);
  const decoded = (s) => s.replace(/&#(x[0-9a-f]+|\d+);/gi, (_m, n) => String.fromCodePoint(/^x/i.test(n) ? parseInt(n.slice(1), 16) : Number(n))).replace(/%40/g, '@');
  const leaks = on.flatMap(([f, s]) => (decoded(s).match(/[\w.-]+@secret\.test/g) ?? []).map((a) => `${a} in ${f}`));
  check(on.length > 10 && leaks.length === 0, `hidden: no address in any of the ${on.length} built text files, sitemap and JSON-LD included`, [...new Set(leaks)].slice(0, 30).join('\n    '));
  const numbers = on.flatMap(([f, s]) => NUMBERS.filter((n) => s.includes(n)).map((n) => `${n} in ${f}`));
  check(on.length > 10 && numbers.length === 0, 'hidden: nor any phone number, as dialled or as printed', numbers.join('\n    '));
  const count = (s, re) => (s.match(re) ?? []).length;
  const shown = count(offHtml, /<a\b[^>]*href="(?:mailto|tel):/g);
  const hidden = count(htmlOf(on), /<a\b[^>]*\bdata-k="(?:mailto|tel)"/g);
  check(shown > 0 && shown === hidden, `hidden: every contact link is still there, encoded — ${hidden} of ${shown}`);
} finally {
  for (const f of added) rmSync(resolve(STARTER, f), { force: true });
  for (const d of ['src/content/stock', 'src/content/updates', 'dist', '.astro', 'node_modules/.astro']) rmSync(resolve(STARTER, d), { recursive: true, force: true });
  for (const [f, body] of saved) writeFileSync(resolve(STARTER, f), body);
}

const failed = results.filter(([ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.error('\n✗ contact protection smoke FAILED'); process.exit(1); }
