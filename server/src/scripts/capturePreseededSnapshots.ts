import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { MAX_ENRICHED_PRS } from '../domain/provenance.js';
import type {
  ExtendedRepoIntel,
  LanguageSlice,
  PrEnrichmentInput,
  ProfileType,
  PullRequestInput,
  ReleaseInput,
} from '../domain/types.js';
import {
  GitHubAdapterService,
  type GitHubRepoMetadata,
  parseGitHubRepoIdentifier,
} from '../services/GitHubAdapterService.js';

dotenv.config();

interface ProfileSeedDefinition {
  fullName: string;
  profileType: ProfileType;
  profileLabel: string;
  profileContext: string;
  coreQuestion: string;
  defaultObjectives: Array<{
    metricKey: 'median_pr_cycle_time_hours' | 'release_interval_days' | 'median_pr_size_lines' | 'ci_pass_rate_pct';
    label: string;
    targetValue: number;
    comparator: 'lte' | 'gte';
    notes: string;
  }>;
}

const PROFILE_DEFINITIONS: ProfileSeedDefinition[] = [
  {
    fullName: 'vitejs/vite',
    profileType: 'ecosystem',
    profileLabel: 'Established Ecosystem',
    profileContext:
      'Mature frontend tooling project with multi-package monorepo release streams and sustained contributor workflows.',
    coreQuestion: 'What does steady, sustained delivery look like at ecosystem scale?',
    defaultObjectives: [
      {
        metricKey: 'median_pr_cycle_time_hours',
        label: 'Median PR review & merge time',
        targetValue: 48,
        comparator: 'lte',
        notes: 'Target median turnaround under 48 hours for ecosystem PRs.',
      },
      {
        metricKey: 'median_pr_size_lines',
        label: 'Sampled PR change size cap',
        targetValue: 250,
        comparator: 'lte',
        notes: 'Keep sampled changes focused for maintainer reviewability.',
      },
    ],
  },
  {
    fullName: 'gelenmedya/rustyfiles',
    profileType: 'ai-assisted',
    profileLabel: 'AI-Assisted Development',
    profileContext:
      'Solo-built, Rust-first desktop application with a native Swift macOS application, heavy AI coding assistance, and an explicit verification process running more than 4,000 automated tests before pushes.',
    coreQuestion: 'What verification discipline accompanies rapid AI-assisted iteration?',
    defaultObjectives: [
      {
        metricKey: 'ci_pass_rate_pct',
        label: 'Sampled CI check pass rate',
        targetValue: 90,
        comparator: 'gte',
        notes: 'Require at least 90% passing CI check outcomes across enriched PR heads.',
      },
      {
        metricKey: 'median_pr_size_lines',
        label: 'Sampled PR change size cap',
        targetValue: 300,
        comparator: 'lte',
        notes: 'Monitor rapid AI-assisted batch sizes across latest merged PRs.',
      },
    ],
  },
  {
    fullName: 'nvdriver/nvdriver',
    profileType: 'hardware-sensitive',
    profileLabel: 'Hardware-Sensitive Development',
    profileContext:
      'Coordinated AI-assisted Rust Linux kernel GPU driver with a hardware support matrix, offline validation, community field reports, and documented hardware recovery risks.',
    coreQuestion: 'How do teams validate large-scale changes when failure modes are costly?',
    defaultObjectives: [
      {
        metricKey: 'ci_pass_rate_pct',
        label: 'Sampled CI gate pass rate',
        targetValue: 95,
        comparator: 'gte',
        notes: 'Strict pre-merge CI validation gate for kernel driver changes.',
      },
      {
        metricKey: 'release_interval_days',
        label: 'Core release cadence target',
        targetValue: 14,
        comparator: 'lte',
        notes: 'Track release cadence across hardware validation milestones.',
      },
    ],
  },
];

export interface PreseededRepoSnapshot {
  profile: ProfileSeedDefinition;
  capturedAt: string;
  metadata: GitHubRepoMetadata;
  languages?: LanguageSlice[];
  pullRequests: PullRequestInput[];
  enrichments: PrEnrichmentInput[];
  releases: ReleaseInput[];
  extendedIntel?: ExtendedRepoIntel;
}

async function captureExtendedIntel(
  adapter: GitHubAdapterService,
  owner: string,
  repo: string,
  defaultBranch: string,
  isFork: boolean,
): Promise<ExtendedRepoIntel> {
  const [openPrRes, verRes, contribRes] = await Promise.all([
    adapter.fetchOpenPullRequestsIntel(owner, repo),
    adapter.fetchVerificationIntel(owner, repo, defaultBranch, isFork),
    adapter.fetchContributorsAndIssuesIntel(owner, repo),
  ]);
  return {
    openPrs: openPrRes.intel,
    verification: verRes.intel,
    contributorsAndIssues: contribRes.intel,
  };
}

async function main(): Promise<void> {
  const token = process.env.GITHUB_TOKEN ?? '';
  const adapter = new GitHubAdapterService({ token });
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const outPath = path.resolve(__dirname, '../seeds/preseededSnapshots.json');
  const enrichIntelOnly = process.argv.includes('--enrich-intel');

  if (enrichIntelOnly) {
    const existingRaw = await fs.readFile(outPath, 'utf8');
    const existing: PreseededRepoSnapshot[] = JSON.parse(existingRaw);
    for (const snap of existing) {
      const { owner, name: repo } = parseGitHubRepoIdentifier(snap.profile.fullName);
      console.log(`Enriching extended header + tab intel for ${snap.profile.fullName}...`);
      const metaRes = await adapter.fetchRepositoryMetadata(owner, repo);
      if (metaRes.data) {
        snap.metadata = metaRes.data;
      }
      const langRes = await adapter.fetchLanguages(owner, repo);
      snap.languages = langRes.languages;
      snap.extendedIntel = await captureExtendedIntel(
        adapter,
        owner,
        repo,
        snap.metadata.defaultBranch,
        Boolean(snap.metadata.isFork),
      );
      console.log(
        `  -> langs: ${langRes.languages.length}, workflows: ${snap.extendedIntel.verification?.workflows.length ?? 0}, contributors: ${snap.extendedIntel.contributorsAndIssues?.contributors.length ?? 0}, openPRs: ${snap.extendedIntel.openPrs?.totalOpenSampled ?? 0}`,
      );
    }
    await fs.writeFile(outPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8');
    console.log(`Updated extended intel in ${outPath}`);
    return;
  }

  const snapshots: PreseededRepoSnapshot[] = [];

  for (const profile of PROFILE_DEFINITIONS) {
    const { owner, name: repo } = parseGitHubRepoIdentifier(profile.fullName);
    console.log(`Capturing public GitHub snapshot for ${profile.fullName}...`);

    const metaRes = await adapter.fetchRepositoryMetadata(owner, repo);
    if (!metaRes.data) {
      throw new Error(`Missing metadata for ${profile.fullName}`);
    }

    const [langRes, prRes, relRes] = await Promise.all([
      adapter.fetchLanguages(owner, repo),
      adapter.fetchClosedPullRequests(owner, repo, null, 2),
      adapter.fetchReleases(owner, repo, null, 1),
    ]);

    const mergedPrs = prRes.data
      .filter((pr) => Boolean(pr.mergedAtGh))
      .sort(
        (a, b) =>
          new Date(b.mergedAtGh ?? 0).getTime() - new Date(a.mergedAtGh ?? 0).getTime(),
      )
      .slice(0, MAX_ENRICHED_PRS);

    const enrichRes = await adapter.enrichMergedPullRequests(
      owner,
      repo,
      mergedPrs.map((pr) => ({ number: pr.number, headSha: pr.headSha })),
    );

    const extendedIntel = await captureExtendedIntel(
      adapter,
      owner,
      repo,
      metaRes.data.defaultBranch,
      metaRes.data.isFork,
    );

    snapshots.push({
      profile,
      capturedAt: new Date().toISOString(),
      metadata: metaRes.data,
      languages: langRes.languages,
      pullRequests: prRes.data,
      enrichments: enrichRes.enriched,
      releases: relRes.data,
      extendedIntel,
    });

    console.log(
      `  -> ${prRes.data.length} closed PRs (${mergedPrs.length} latest merged), ${enrichRes.enriched.length} enriched (${enrichRes.status}), ${relRes.data.length} releases.`,
    );
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, `${JSON.stringify(snapshots, null, 2)}\n`, 'utf8');
  console.log(`Saved genuine snapshots to ${outPath}`);
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Failed to capture snapshots:', err);
    process.exit(1);
  });
}
