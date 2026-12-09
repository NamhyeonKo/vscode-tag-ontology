import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const STABLE_SEMVER = /^\d+\.\d+\.\d+$/;

function parseArgs(argv) {
  let dir = '.';
  let tag = process.env.GITHUB_REF_NAME ?? '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dir' && i + 1 < argv.length) {
      dir = argv[++i];
    } else if (arg === '--tag' && i + 1 < argv.length) {
      tag = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  return { dir, tag };
}

function fail(message) {
  console.error(`Release check failed: ${message}`);
  process.exit(1);
}

const { dir, tag } = parseArgs(process.argv.slice(2));

if (!STABLE_SEMVER.test(tag) || tag === '0.0.0') {
  fail(`Release tag must be plain X.Y.Z above 0.0.0 (got "${tag}").`);
}

const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
if (pkg.version !== tag) {
  fail(`package.json version (${String(pkg.version)}) must equal release tag (${tag}).`);
}

const coreVersion = pkg.dependencies?.['tag-ontology'];
if (typeof coreVersion !== 'string' || !STABLE_SEMVER.test(coreVersion)) {
  fail(`dependencies["tag-ontology"] must be an exact X.Y.Z release (got "${String(coreVersion)}").`);
}

const changelog = readFileSync(join(dir, 'CHANGELOG.md'), 'utf8');
const escapedTag = tag.replaceAll('.', '\\.');
const headingPattern = new RegExp(`^## ${escapedTag}(?:\\s|$)`, 'm');
if (!headingPattern.test(changelog)) {
  fail(`CHANGELOG.md is missing a "## ${tag}" heading.`);
}

console.log(`Release check passed for ${tag} (tag-ontology ${coreVersion}).`);
