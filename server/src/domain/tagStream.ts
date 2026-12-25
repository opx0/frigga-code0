import { roundTo } from './stats.js';

export function computeCycleTimeHours(
  createdAt: string | Date,
  mergedAt: string | Date | null | undefined,
): number | null {
  if (!mergedAt) {
    return null;
  }
  const createdMs = createdAt instanceof Date ? createdAt.getTime() : new Date(createdAt).getTime();
  const mergedMs = mergedAt instanceof Date ? mergedAt.getTime() : new Date(mergedAt).getTime();
  if (!Number.isFinite(createdMs) || !Number.isFinite(mergedMs)) {
    return null;
  }
  return roundTo(Math.max(0, (mergedMs - createdMs) / 3_600_000), 2);
}

const KNOWN_BOT_LOGINS = new Set([
  'dependabot',
  'dependabot-preview',
  'renovate',
  'renovate-bot',
  'mergify',
  'allcontributors',
  'github-actions',
  'pre-commit-ci',
  'imgbot',
  'codecov',
]);

const CHANGESET_OR_NPM_TAG_RE = /^(.+?)@v?\d+\.\d+/i;
const CORE_SEMVER_TAG_RE = /^v?\d+\.\d+(?:\.\d+)?(?:[-+].*)?$/i;
const SLASH_PACKAGE_TAG_RE = /^(.+?)\/v?\d+\.\d+/i;
const HYPHEN_PACKAGE_TAG_RE = /^([a-zA-Z0-9_.]+?)-v\d+\.\d+/;

const REVERT_TITLE_PATTERNS = [
  /^(revert|rollback|hotfix)\b/i,
  /^\[?(revert|rollback|hotfix)\]?[:\s-]/i,
  /\brevert\s+["'`](.+?)["'`]/i,
  /\breverts?\s+#\d+/i,
] as const;

const REVERT_REF_PREFIXES = ['revert-', 'rollback-', 'hotfix-', 'hotfix/'] as const;
const REVERT_LABELS = new Set(['revert', 'rollback', 'hotfix']);

export function isBotAccount(login: string, authorType?: string | null): boolean {
  if (authorType && authorType.toLowerCase() === 'bot') {
    return true;
  }
  const normalized = login.trim().toLowerCase();
  if (!normalized) {
    return false;
  }
  return normalized.endsWith('[bot]') || KNOWN_BOT_LOGINS.has(normalized);
}

export function parseTagStream(tagName: string): string {
  const trimmed = tagName.trim();
  if (!trimmed) {
    return 'core';
  }

  const atMatch = trimmed.match(CHANGESET_OR_NPM_TAG_RE);
  if (atMatch?.[1]) {
    return atMatch[1];
  }

  if (CORE_SEMVER_TAG_RE.test(trimmed)) {
    return 'core';
  }

  const slashMatch = trimmed.match(SLASH_PACKAGE_TAG_RE);
  if (slashMatch?.[1]) {
    return slashMatch[1];
  }

  const dashMatch = trimmed.match(HYPHEN_PACKAGE_TAG_RE);
  if (dashMatch?.[1]) {
    return dashMatch[1];
  }

  return 'core';
}

export function extractLinkedPrNumbers(title: string): number[] {
  const matches = title.matchAll(/#(\d+)\b/g);
  const unique = new Set<number>();
  for (const match of matches) {
    const num = Number.parseInt(match[1] ?? '', 10);
    if (Number.isFinite(num) && num > 0) {
      unique.add(num);
    }
  }
  return Array.from(unique);
}

export function isRevertPullRequest(
  title: string,
  headRef?: string | null,
  labels?: string[],
): boolean {
  const normalizedTitle = title.trim();
  if (REVERT_TITLE_PATTERNS.some((pattern) => pattern.test(normalizedTitle))) {
    return true;
  }

  if (headRef) {
    const normalizedRef = headRef.trim().toLowerCase();
    if (REVERT_REF_PREFIXES.some((prefix) => normalizedRef.startsWith(prefix))) {
      return true;
    }
  }

  return (labels ?? []).some((label) => REVERT_LABELS.has(label.trim().toLowerCase()));
}
