#!/usr/bin/env node
import { createJiti } from 'jiti';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url);
const { encodeContact, maskContact, protectLinks } = await jiti.import(resolve(PKG, 'src/protect.ts'));

const results = [];
const check = (ok, name, detail = '') => {
  results.push(!!ok);
  console.log(`${ok ? '✓' : '✗'} ${name}${ok || !detail ? '' : `\n    ${detail}`}`);
};
const eq = (got, want, name) => check(got === want, name, `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);

// The browser half of the contract, lifted out of the shipped entrypoint so the two are exercised as one pair.
const decSrc = readFileSync(resolve(PKG, 'src/entrypoints.mjs'), 'utf8').match(/function dec\(s\)\s*\{[^}]*\}/);
check(!!decSrc, 'src/entrypoints.mjs still ships a dec() to invert encodeContact()');
const dec = decSrc ? new Function(`${decSrc[0]}; return dec;`)() : () => '';

const ADDRESSES = ['carl@example.test', '+46 70 123 45 67', 'post@gronare.se', 'a', 'åäö@example.test'];
for (const value of ADDRESSES) {
  eq(dec(encodeContact(value)), value, `the client decoder recovers ${JSON.stringify(value)}`);
}

check(ADDRESSES.every((v) => !encodeContact(v).includes(v)),
  'the plain address never appears verbatim in the encoded string — that is the whole point');
check(encodeContact('carl@example.test') !== btoa('carl@example.test'),
  'the value is reversed before base64, not merely base64-encoded');
eq(encodeContact('carl@example.test'), btoa('carl@example.test'.split('').reverse().join('')),
  'encodeContact is exactly base64(reverse(value))');

eq(encodeContact(''), '', 'an empty value encodes to an empty string');
eq(encodeContact(undefined), '', 'an absent value encodes to an empty string instead of "undefined"');
eq(dec(''), '', 'the decoder maps an empty string back to an empty string');

for (const value of ['070–123 45 67', 'a@b.se?subject=Fråga – pris 🙂']) {
  eq(dec(encodeContact(value)), value, `text outside latin-1 survives the round trip: ${JSON.stringify(value)}`);
}

eq(maskContact('carl@example.test'), '••••@•••••••.••••', 'maskContact keeps the address shape and hides the characters');
eq(maskContact('+46 70 123 45 67'), '+•• •• ••• •• ••', 'digits are masked, punctuation and spaces survive');
eq(maskContact('åäö'), '•••', 'non-ASCII letters are masked too');
eq(maskContact('carl@example.test').length, 'carl@example.test'.length, 'masking preserves the length');
eq(maskContact(undefined), '', 'an absent value masks to an empty string');

// What a reader gets back once the page script has run, rebuilt here from the encoded attributes.
const revealed = (html) => html
  .replace(/<span class="js-contact-val" data-d="([^"]*)">[^<]*<\/span>/g, (_m, d) => dec(d))
  .replace(/href="#" data-k="(\w+)" data-t="([^"]*)"/g, (_m, k, t) => `href="${k}:${dec(t)}"`);
const hides = (html, secret, name) => {
  const out = protectLinks(html, 'Reveal');
  check(!out.includes(secret) && out.includes('js-contact'), `${name} is hidden`, out);
  return out;
};

const button = hides('<a href="mailto:a@b.se" class="btn">a@b.se →</a>', 'a@b.se', 'a button labelled with the address');
check(/class="btn js-contact"/.test(button) && button.endsWith(' →</a>'), 'the button keeps its class and its arrow', button);
check(revealed(button).includes('href="mailto:a@b.se"') && revealed(button).includes('>a@b.se →<'), 'and reads the same once revealed', revealed(button));
const sentence = hides('<a href="mailto:a@b.se">Rather talk? a@b.se</a>', 'a@b.se', 'an address inside a longer label');
check(sentence.includes('Rather talk? <span'), 'only the address part is masked', sentence);
const named = hides('<a href="mailto:a@b.se?subject=x&amp;body=y">Mail us</a>', 'a@b.se', 'a link with words for a label');
check(named.includes('>Mail us<') && !named.includes('aria-label'), 'a label without the address stays readable and keeps its own name', named);
check(revealed(named).includes('mailto:a@b.se?subject=x&body=y'), 'the subject and body survive, entities decoded', revealed(named));
hides('<a href="&#109;ailto:a&#64;b.se">a&#x40;b.se</a>', 'b.se', 'an entity-encoded address');
hides("<a href='mailto:a@b.se'>x</a>", 'a@b.se', 'a single-quoted href');
hides('<a href=mailto:a@b.se>x</a>', 'a@b.se', 'an unquoted href');
hides('<a class="card" href="mailto:a@b.se"><h3>Mail</h3><p>Write to a@b.se &copy; &amp; co</p></a>', 'a@b.se', 'an address nested in a card link');
check(protectLinks('<a href="mailto:a@b.se">a@b.se &copy; &amp; co</a>').endsWith('</span> &copy; &amp; co</a>'), 'entities beside a masked address are left alone');
const titled = hides('<a href="mailto:a@b.se" title="Mail a@b.se" aria-label="Our mail">x</a>', 'a@b.se', 'an address in a title');
check(titled.includes(`data-c-title="${encodeContact('Mail a@b.se')}"`) && titled.includes('aria-label="Our mail"'), 'the title is encoded and an own aria-label kept', titled);
const phone = hides('<a href="tel:+46701234567">Call 070-123 45 67 24/7</a>', '123 45', 'a phone number written another way than the one dialled');
check(revealed(phone).includes('Call 070-123 45 67 24/7'), 'and it reads the same once revealed', revealed(phone));
for (const same of [
  '<a href="https://x.se/?q=a@b.se">a@b.se</a>', '<p>No links, 5 &gt; 3</p>', '<a href="/kontakt/">Contact</a>', '<a>x</a>', '<abbr title="x">y</abbr>',
  '<script>var s = \'<a href="mailto:a@b.se">x</a>\';</script>', '<!-- <a href="mailto:a@b.se">x</a> -->',
]) eq(protectLinks(same, 'Reveal'), same, `left byte for byte: ${same.slice(0, 40)}`);
eq(protectLinks(button, 'Reveal'), button, 'a link already hidden is not hidden twice');

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} contact-protection checks passed`);
if (failed) { console.error('\n✗ protect unit tests FAILED'); process.exit(1); }
