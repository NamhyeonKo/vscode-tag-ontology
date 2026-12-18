import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

const read = dir => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));

function findPackageDir(name, from, root) {
  const candidates = [from];
  try {
    const real = realpathSync(from);
    if (real !== from) candidates.push(real);
  } catch {
    // Ignore unresolved symlink paths.
  }
  for (const start of candidates) {
    let current = start;
    while (true) {
      const candidate = join(current, 'node_modules', name);
      if (existsSync(join(candidate, 'package.json'))) return candidate;
      if (dirname(current) === current) break;
      current = dirname(current);
    }
  }
  const top = join(root, 'node_modules', name);
  return existsSync(join(top, 'package.json')) ? top : undefined;
}

// Collect the licence notice of every bundled runtime dependency (and its transitive runtime dependencies) so minifying
// does not strip third-party MIT/ISC/BSD attribution notices from shipped bundles.
export function licenseNotice(root) {
  const found = new Map();
  const visit = (name, from) => {
    if (found.has(name)) return;
    const dir = findPackageDir(name, from, root);
    if (!dir) throw new Error(`Dependency not installed: ${name}`);
    found.set(name, dir);
    for (const dependency of Object.keys(read(dir).dependencies ?? {})) {
      visit(dependency, dir);
    }
  };
  for (const name of Object.keys(read(root).dependencies ?? {})) {
    visit(name, root);
  }
  const byText = new Map();
  for (const [name, dir] of [...found].sort(([a], [b]) => a.localeCompare(b))) {
    const pkg = read(dir);
    const file = readdirSync(dir).find(each => /^licen[cs]e(\.(md|txt))?$/i.test(each));
    const text = file ? readFileSync(join(dir, file), 'utf8').trim() : String(pkg.license);
    byText.set(text, [...(byText.get(text) ?? []), `${name}@${pkg.version}`]);
  }
  const body = [...byText].map(([text, names]) => `${names.join(', ')}\n\n${text}`).join('\n\n---\n\n');
  return `/*!\nTag Ontology bundles the packages below. Their licences follow.\n\n${body.replaceAll('*/', '* /')}\n*/`;
}
