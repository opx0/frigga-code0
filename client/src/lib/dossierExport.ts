import type { RepositoryAnalyticsResult } from '../types/api.ts';

export function buildRepoDossierMarkdown(data: RepositoryAnalyticsResult): string {
  const repo = data.repository;
  const m = data.metrics;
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
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      repository: data.repository,
      filters: data.filters,
      metrics: data.metrics,
      objectives: data.objectives,
      distributions: data.distributions,
      measurementDistinctions: data.measurementDistinctions,
    },
    null,
    2,
  );
  triggerFileDownload(
    `${repoSlug(data.repository.fullName)}-shiptrace-dossier.json`,
    payload,
    'application/json',
  );
}
