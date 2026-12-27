import type { MomentumDelta, RepositoryAnalyticsResult } from '../types/api.ts';

function formatMomentumExportLine(label: string, delta: MomentumDelta | null): string {
  if (!delta) {
    return `- **${label}:** Unavailable`;
  }
  if (delta.direction === 'insufficient') {
    return `- **${label}:** Insufficient prior sample (${delta.windowLabel}, prior n=${delta.previousSampleSize})`;
  }
  const changeText =
    delta.percentDelta !== null
      ? `${delta.percentDelta > 0 ? '+' : ''}${delta.percentDelta}%`
      : delta.absoluteDelta !== null
        ? `${delta.absoluteDelta > 0 ? '+' : ''}${delta.absoluteDelta}`
        : 'n/a';
  return `- **${label}:** ${changeText} ${delta.windowLabel} (${delta.direction}, prior n=${delta.previousSampleSize})`;
}

export function buildRepoDossierMarkdown(data: RepositoryAnalyticsResult): string {
  const repo = data.repository;
  const m = data.metrics;
  const bf = data.distributions.busFactor;
  const langSummary =
    repo.languages && repo.languages.length > 0
      ? repo.languages
          .slice(0, 5)
          .map((l) => `${l.name} ${l.pct}%`)
          .join(' · ')
      : repo.language ?? 'n/a';

  const lines: string[] = [
    `# ShipTrace dossier for ${repo.fullName}`,
    '',
    `- **Profile:** ${repo.profileLabel}`,
    `- **Repository:** ${repo.htmlUrl}`,
    `- **Description:** ${repo.description ?? 'n/a'}`,
    `- **Default Branch:** \`${repo.defaultBranch}\` · **License:** ${repo.licenseName ?? 'n/a'}`,
    `- **Languages:** ${langSummary}`,
    `- **Window:** ${data.filters.windowDays === 'all' ? 'All history' : `${data.filters.windowDays} days`} (anchored ${data.windowAnchoredAt})`,
    `- **Sync Status:** ${repo.syncStatus} (${repo.enrichmentStatus} enrichment)`,
    '',
    '## Core Metrics & Provenance',
    '',
    '| Metric | Value | Provenance | Sample | Boundary |',
    '|---|---|---|---|---|',
  ];

  const metricRows = [
    m.medianPrCycleTimeHours,
    m.p90PrCycleTimeHours,
    m.mergedPrThroughputPerWeek,
    m.prRejectionRatePct,
    m.releaseIntervalDays,
    m.medianPrSizeLines,
    m.ciPassRatePct,
    m.selfMergedPrRatePct,
    m.uncommentedMergeRatePct,
    m.revertHeuristicPrs,
    m.correctiveAnnotatedReleases,
    m.rapidFollowUpReleases,
    m.topContributorSharePct,
    m.deploymentReworkRate,
    m.failedDeploymentRecoveryTime,
  ];

  for (const item of metricRows) {
    lines.push(
      `| ${item.label} | ${item.displayValue} | ${item.provenance} | n=${item.sampleSize} | ${item.boundaryDefinition} |`,
    );
  }

  lines.push('', '## Momentum', '');
  if (data.filters.windowDays === 'all') {
    lines.push('- Momentum deltas are not computed for the all-history window.');
  } else {
    lines.push(
      formatMomentumExportLine('Cycle time', data.distributions.momentum.cycleTime),
      formatMomentumExportLine('Merged PR throughput', data.distributions.momentum.throughput),
      formatMomentumExportLine('Release interval', data.distributions.momentum.releaseInterval),
    );
  }

  lines.push('', '## Bus Factor', '');
  lines.push(
    `- **Window PR bus factor (>50%):** ${
      bf.windowPrBusFactor !== null
        ? `${bf.windowPrBusFactor} ${bf.windowPrBusFactor === 1 ? 'author' : 'authors'}`
        : 'No merged PRs in window'
    } (${bf.windowActiveAuthorCount} active PR authors)`,
  );
  lines.push(
    `- **Commit bus factor (>50%):** ${
      bf.allTimeCommitBusFactor !== null
        ? `${bf.allTimeCommitBusFactor} ${bf.allTimeCommitBusFactor === 1 ? 'contributor' : 'contributors'}`
        : 'Contributors intel not loaded'
    }`,
  );
  if (bf.top1AuthorLogin && bf.top1AuthorSharePct !== null) {
    lines.push(`- **Top window PR author:** @${bf.top1AuthorLogin} (${bf.top1AuthorSharePct}%)`);
  }

  lines.push('', '## Delivery Objectives', '');
  if (data.objectives.length === 0) {
    lines.push('- No delivery objectives configured.');
  } else {
    for (const obj of data.objectives) {
      const symbol = obj.comparator === 'lte' ? '≤' : '≥';
      lines.push(
        `- **[${obj.status.toUpperCase()}]** ${obj.label}: target ${symbol} ${obj.targetValue} ${obj.unit}, actual ${obj.actualValue ?? 'n/a'} ${obj.unit}${obj.notes ? `, notes: _${obj.notes}_` : ''}`,
      );
    }
  }

  const annotatedReleases = data.evidence.releases.filter((r) => Boolean(r.annotation));
  lines.push('', '## Team Release Annotations', '');
  if (annotatedReleases.length === 0) {
    lines.push('- No manual release annotations recorded.');
  } else {
    for (const rel of annotatedReleases) {
      lines.push(
        `- **${rel.tagName}** (${rel.tagStream}): \`${rel.annotation!.classification}\`${rel.annotation!.note ? `, ${rel.annotation!.note}` : ''}`,
      );
    }
  }

  lines.push('', '## Measurement Distinctions', '');
  for (const rule of data.measurementDistinctions) {
    lines.push(`- ${rule}`);
  }

  return `${lines.join('\n')}\n`;
}

export function buildRepoDossierJson(data: RepositoryAnalyticsResult): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      repository: data.repository,
      filters: data.filters,
      metrics: data.metrics,
      objectives: data.objectives,
      distributions: {
        ...data.distributions,
        momentum: data.distributions.momentum,
        busFactor: data.distributions.busFactor,
      },
      measurementDistinctions: data.measurementDistinctions,
    },
    null,
    2,
  );
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function repoSlug(fullName: string): string {
  return fullName.replace('/', '-');
}

export function downloadRepoDossierMarkdown(data: RepositoryAnalyticsResult): void {
  const markdown = buildRepoDossierMarkdown(data);
  triggerFileDownload(
    `${repoSlug(data.repository.fullName)}-shiptrace-dossier.md`,
    markdown,
    'text/markdown;charset=utf-8',
  );
}

export function downloadRepoDossierJson(data: RepositoryAnalyticsResult): void {
  const payload = buildRepoDossierJson(data);
  triggerFileDownload(
    `${repoSlug(data.repository.fullName)}-shiptrace-dossier.json`,
    payload,
    'application/json',
  );
}
