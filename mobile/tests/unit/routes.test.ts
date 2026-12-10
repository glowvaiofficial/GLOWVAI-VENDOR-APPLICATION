// Route table vs files on disk: every literal route the app navigates to (router.push/replace/navigate, href,
// pathname, the tab bar items, route constants) must be a real screen file under app/. A dead link fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../..');
const APP = path.join(ROOT, 'app');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(e.name)) out.push(full);
  }
  return out;
}

/** Screen routes from files: app/(vendor)/orders.tsx -> "/(vendor)/orders"; app/index.tsx -> "/". */
const screens = new Set(
  walk(APP)
    .map(f => path.relative(APP, f).split(path.sep).join('/').replace(/\.(tsx|ts)$/, ''))
    .filter(r => !r.split('/').pop()!.startsWith('_'))
    .map(r => ('/' + r).replace(/\/index$/, '') || '/'),
);

const sources = [...walk(APP), ...walk(path.join(ROOT, 'src'))].filter(f => !f.includes(`${path.sep}tests${path.sep}`));

const PATTERNS = [
  /(?:push|replace|navigate)\(\s*(?:\{\s*pathname:\s*)?['"]([^'"]+)['"]/g,
  /href=\{?\s*['"]([^'"]+)['"]/g,
  /\bpathname:\s*['"](\/[^'"]+)['"]/g,
  /\b[A-Z_]*ROUTE\s*=\s*['"](\/[^'"]*)['"]/g,
  /\bhref:\s*['"](\/[^'"]+)['"]/g,
  /\broute:\s*['"](\/[^'"]+)['"]/g,
];

const links: { file: string; route: string }[] = [];
for (const file of sources) {
  const text = fs.readFileSync(file, 'utf8');
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      const route = m[1].split('?')[0];
      if (route.startsWith('/')) links.push({ file: path.relative(ROOT, file), route });
    }
  }
}

test('the screen scan finds the app screens and links', () => {
  assert.ok(screens.has('/(vendor)/home') && screens.has('/(auth)/login') && screens.has('/'));
  assert.ok(links.length > 30, `only ${links.length} links found`);
});

test('every navigation target is a real screen file', () => {
  const dead = links.filter(l => !screens.has(l.route));
  assert.deepEqual(dead, [], 'dead links: ' + dead.map(d => `${d.route} in ${d.file}`).join(', '));
});

test('the five tabs are real screens, in order', () => {
  const nav = fs.readFileSync(path.join(ROOT, 'src/components/MobileBottomNav.tsx'), 'utf8');
  const hrefs = [...nav.matchAll(/key: '(\w+)'[^}]*href: '([^']+)'/g)].map(m => [m[1], m[2]]);
  assert.deepEqual(hrefs.map(h => h[0]), ['home', 'orders', 'catalog', 'earnings', 'profile']);
  for (const [key, href] of hrefs) {
    assert.equal(href, `/(vendor)/${key}`);
    assert.ok(screens.has(href), `${href} has no file`);
  }
});

test('the tab layout declares exactly the five tab screens', () => {
  const layout = fs.readFileSync(path.join(APP, '(vendor)/_layout.tsx'), 'utf8');
  const names = [...layout.matchAll(/<Tabs\.Screen name="(\w[\w-]*)"/g)].map(m => m[1]);
  assert.deepEqual(names, ['home', 'orders', 'catalog', 'earnings', 'profile']);
});

// ── Frame and routing completeness ──────────────────────────────────────────────────────────────────────────────
const TABS = ['home', 'orders', 'catalog', 'earnings', 'profile'];
const vendorScreens = [...screens].filter(r => r.startsWith('/(vendor)/')).map(r => r.replace('/(vendor)/', ''));
const secondary = vendorScreens.filter(n => !TABS.includes(n));
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('every screen is reachable: some link, redirect or router call points to it', () => {
  const linked = new Set(links.map(l => l.route));
  // Entered by the session router, the status screen, or an in-app template route, not by a literal link.
  // register and forgot-password are kept as routes but sign-in is phone-code only, so no UI links to them.
  const entryOnly = new Set(['/', '/(auth)/otp', '/(auth)/register', '/(auth)/forgot-password']);
  const orphans = [...screens].filter(r => !linked.has(r) && !entryOnly.has(r));
  assert.deepEqual(orphans, [], 'screens nothing links to: ' + orphans.join(', '));
});

test('every secondary vendor screen belongs to a tab, so the bottom bar highlights the right section', () => {
  const nav = read('src/components/MobileBottomNav.tsx');
  const section = nav.slice(nav.indexOf('const SECTION_OF'), nav.indexOf('};', nav.indexOf('const SECTION_OF')));
  const missing = secondary.filter(n => !new RegExp(`[ 	]'?${n}'?:`).test(section));
  assert.deepEqual(missing, [], 'no SECTION_OF entry for: ' + missing.join(', '));
});

test('every secondary vendor screen has a back button (no dead ends)', () => {
  const noBack = secondary.filter(n => {
    const src = read(`app/(vendor)/${n}.tsx`);
    return !/showBack|ComingLater|onBack|SellerHeader|header-back/.test(src);
  });
  assert.deepEqual(noBack, [], 'screens with no way back: ' + noBack.join(', '));
});

test('the vendor screens are drawn by the shared ScreenShell frame, not their own header', () => {
  const bad = vendorScreens.filter(n => {
    const src = read(`app/(vendor)/${n}.tsx`);
    return !/ScreenShell|ComingLater/.test(src) && !/<AppHeader/.test(src);
  });
  assert.deepEqual(bad, [], 'screens outside the frame: ' + bad.join(', '));
});

test('the navigators set the shared animations', () => {
  for (const f of ['app/_layout.tsx', 'app/(auth)/_layout.tsx', 'app/(onboarding)/_layout.tsx']) {
    assert.ok(read(f).includes('useStackScreenOptions'), `${f} does not use the shared stack options`);
  }
});

test('the app uses no raw hex colours outside the theme', () => {
  const offenders: string[] = [];
  for (const f of sources) {
    const rel = path.relative(ROOT, f).split(path.sep).join('/');
    if (rel.startsWith('src/theme/') || rel === 'src/features/notifications/pushRules.ts') continue;
    const code = fs.readFileSync(f, 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    if (/['"`]#[0-9A-Fa-f]{3,8}['"`]/.test(code)) offenders.push(rel);
  }
  assert.deepEqual(offenders, [], 'hard-coded colours in: ' + offenders.join(', '));
});

test('expo-notifications and expo-location are only loaded lazily, so a missing native module cannot crash a screen', () => {
  for (const f of sources) {
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!/^import .* from 'expo-(notifications|location)'/m.test(text), `${path.relative(ROOT, f)} imports a native module at the top`);
  }
});
