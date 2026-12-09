import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Issue } from 'tag-ontology';
import { OverlayError, overlayIssues, readOverlay, resolveLink, scan } from 'tag-ontology/vault';
import { inDocs } from './project.ts';

/** Collected note metadata with merged tags, resolved intra-project document links, and optional mtime. */
export interface DocumentInfo {
  path: string;
  tags: string[];
  links: string[];
  mtime?: number;
}

/** Project-relative overlay tag files read in merge precedence order. */
export const OVERLAY_FILES = ['.tow/documents.json', '.tow/documents.local.json'] as const;

function readExistingOverlay(root: string): { overlay: Map<string, string[]>; errors: string[] } {
  const files = OVERLAY_FILES.filter(file => existsSync(join(root, file)));
  if (files.length === 0) {
    return { overlay: new Map(), errors: [] };
  }
  try {
    return { overlay: readOverlay(root, files), errors: [] };
  } catch (error) {
    if (!(error instanceof OverlayError)) {
      throw error;
    }
    return { overlay: new Map(), errors: [error.message] };
  }
}

function resolveDocumentLinks(collectedPaths: readonly string[], from: string, targets: readonly string[]): string[] {
  const resolved: string[] = [];
  const seen = new Set<string>();
  for (const target of targets) {
    const hit = resolveLink(collectedPaths, from, target);
    if (hit !== null && !seen.has(hit)) {
      seen.add(hit);
      resolved.push(hit);
    }
  }
  return resolved;
}

function fileMtime(file: string): number {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Scan notes under `root`, apply `scope` exclusions and `docs` prefixes, merge overlay tags,
 * resolve links among collected notes, and return documents with scan/overlay issues and errors.
 */
export function collectDocuments(
  root: string,
  scope: { exclude: readonly string[]; docs: readonly string[] },
): { documents: DocumentInfo[]; issues: Issue[]; errors: string[] } {
  const scanned = scan(root, { exclude: [...scope.exclude] });
  const notes = scanned.notes.filter(note => inDocs(note.path, scope.docs));
  const collectedPaths = notes.map(note => note.path);
  const { overlay, errors } = readExistingOverlay(root);

  const documents = notes.map(note => ({
    path: note.path,
    tags: [...new Set([...note.tags, ...note.bodyTags, ...(overlay.get(note.path) ?? [])])],
    links: resolveDocumentLinks(collectedPaths, note.path, note.links),
    mtime: fileMtime(join(root, note.path)),
  }));

  const scanIssues = scanned.issues.filter(item => item.path === undefined || inDocs(item.path, scope.docs));
  const issues = [...scanIssues, ...overlayIssues(root, overlay, new Set(collectedPaths))];

  return { documents, issues, errors };
}
