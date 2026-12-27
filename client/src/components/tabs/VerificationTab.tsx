import {
  ArrowsClockwiseIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  ListChecksIcon,
  LockIcon,
  PlayCircleIcon,
  RobotIcon,
  ShieldCheckIcon,
  ShieldIcon,
  WarningIcon,
  XCircleIcon,
  XIcon,
} from '../icons.ts';
import { useEffect } from 'react';
import { formatDuration } from '../../lib/format.ts';
import type { EvidenceSelection, RepositoryAnalyticsResult } from '../../types/api.ts';
import { ProvenanceBadge } from '../ProvenanceBadge.tsx';

interface VerificationTabProps {
  data: RepositoryAnalyticsResult;
  onInspectEvidence: (selection: EvidenceSelection) => void;
  onRequestVerification: (force?: boolean) => void;
  isLoadingVerification: boolean;
}

export function VerificationTab({
  data,
  onInspectEvidence,
  onRequestVerification,
  isLoadingVerification,
}: VerificationTabProps) {
  const verification = data.extendedIntel?.verification ?? null;

  useEffect(() => {
    if (!verification) {
      onRequestVerification(false);
    }
  }, [verification, onRequestVerification]);

  const ciCounts = data.distributions.ciStatusCounts;
  const ciTotalInSample =
    ciCounts.pass + ciCounts.fail + ciCounts.pending + ciCounts.neutral + ciCounts.none;

  const botPct = data.distributions.botPrSharePct;
  const m = data.metrics;

  const hygieneItems = verification?.communityProfile.files
    ? [
        { key: 'readme', label: 'README', present: verification.communityProfile.files.readme },
        { key: 'license', label: 'LICENSE', present: verification.communityProfile.files.license },
        {
          key: 'contributing',
          label: 'CONTRIBUTING',
          present: verification.communityProfile.files.contributing,
        },
        {
          key: 'codeOfConduct',
          label: 'CODE_OF_CONDUCT',
          present: verification.communityProfile.files.codeOfConduct,
        },
        {
          key: 'security',
          label: 'SECURITY.md',
          present: verification.communityProfile.files.security,
        },
        {
          key: 'issueTemplate',
          label: 'Issue template',
          present: verification.communityProfile.files.issueTemplate,
        },
        {
          key: 'prTemplate',
          label: 'PR template',
          present: verification.communityProfile.files.prTemplate,
        },
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="sp-card flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--sp-text)]">
            Verification, CI Health &amp; Repository Hygiene
          </h2>
          <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
            Actions workflow reliability, community profile standards, and code ownership signals
            {verification?.fetchedAt
              ? ` · cached ${new Date(verification.fetchedAt).toLocaleString()}`
              : ''}
          </p>
        </div>

        <button
          type="button"
          disabled={isLoadingVerification}
          onClick={() => onRequestVerification(true)}
          className="sp-btn sp-btn-secondary"
        >
          <ArrowsClockwiseIcon
            size={12}
            weight="bold"
            className={isLoadingVerification ? 'animate-spin' : ''}
            aria-hidden="true"
          />
          <span>{isLoadingVerification ? 'Refreshing…' : 'Refresh Verification'}</span>
        </button>
      </div>

      {verification?.errorNote ? (
        <div role="status" className="sp-tone-amber flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs">
          <WarningIcon size={14} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
          <span>{verification.errorNote}</span>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="GitHub Actions workflows and runs" className="sp-card p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <PlayCircleIcon size={17} className="text-[var(--sp-accent)]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                GitHub Actions &amp; Workflow Runs
              </h3>
            </div>
            {verification ? (
              <span className="rounded-full bg-[var(--sp-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--sp-text-silver)] tabular-nums">
                {verification.workflows.length} workflows
              </span>
            ) : null}
          </div>

          {verification ? (
            <>
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Recent run pass</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {verification.workflowRuns.passRatePct !== null
                      ? `${verification.workflowRuns.passRatePct}%`
                      : 'n/a'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Median duration</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {formatDuration(verification.workflowRuns.medianDurationSec)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/50 p-3">
                  <span className="text-[11px] text-[var(--sp-text-muted)]">Sampled runs</span>
                  <p className="font-display mt-1 text-xl font-extrabold text-[var(--sp-text)] tabular-nums">
                    {verification.workflowRuns.totalChecked}
                  </p>
                </div>
              </div>

              {verification.workflows.length > 0 ? (
                <div className="mt-4">
                  <p className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                    Active workflows
                  </p>
                  <ul className="mt-2 divide-y divide-[var(--sp-border-rule)] rounded-xl border border-[var(--sp-border)]">
                    {verification.workflows.slice(0, 6).map((wf) => (
                      <li
                        key={wf.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <a
                          href={wf.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 truncate font-medium text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                        >
                          {wf.name}
                        </a>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                            wf.state === 'active'
                              ? 'sp-tone-emerald border'
                              : 'bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]'
                          }`}
                        >
                          {wf.state}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="mt-4 text-xs text-[var(--sp-text-muted)]">
                  No GitHub Actions workflows reported.
                </p>
              )}

              {verification.workflowRuns.recentRuns.length > 0 ? (
                <div className="mt-4">
                  <p className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                    Recent workflow runs
                  </p>
                  <ul className="mt-2 divide-y divide-[var(--sp-border-rule)] rounded-xl border border-[var(--sp-border)]">
                    {verification.workflowRuns.recentRuns.slice(0, 5).map((run) => (
                      <li
                        key={run.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <a
                          href={run.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[var(--sp-text)] hover:text-[var(--sp-accent)] hover:underline"
                        >
                          {run.conclusion === 'success' ? (
                            <CheckCircleIcon
                              size={12}
                              weight="fill"
                              className="flex-none text-[var(--sp-emerald-fg)]"
                              aria-hidden="true"
                            />
                          ) : run.conclusion === 'failure' ? (
                            <XCircleIcon
                              size={12}
                              weight="fill"
                              className="flex-none text-[var(--sp-rose-fg)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <ClockIcon
                              size={12}
                              className="flex-none text-[var(--sp-amber-fg)]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{run.name}</span>
                        </a>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--sp-text-muted)] tabular-nums">
                          {formatDuration(run.durationSec)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/50 p-6 text-center text-xs text-[var(--sp-text-muted)]">
              {isLoadingVerification
                ? 'Loading workflows & runs…'
                : 'Click Refresh Verification to inspect GitHub Actions workflows.'}
            </p>
          )}
        </section>

        <div className="space-y-4">
          <section aria-label="Sampled PR head-commit check runs" className="sp-card p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                  Sampled PR Head Check Runs (Latest ≤15)
                </h3>
                <p className="mt-0.5 text-xs text-[var(--sp-text-muted)]">
                  Pre-merge CI pass rate:{' '}
                  <strong className="font-bold text-[var(--sp-text)]">
                    {m.ciPassRatePct.displayValue}
                  </strong>
                </p>
              </div>
              <ProvenanceBadge
                provenance={m.ciPassRatePct.provenance}
                dataSource={m.ciPassRatePct.dataSource}
                boundaryDefinition={m.ciPassRatePct.boundaryDefinition}
                sampleSize={m.ciPassRatePct.sampleSize}
              />
            </div>

            {ciTotalInSample > 0 ? (
              <>
                <div
                  aria-hidden="true"
                  className="mt-3.5 flex h-2 w-full overflow-hidden rounded-full bg-[var(--sp-surface-muted)]"
                >
                  {ciCounts.pass > 0 ? (
                    <div
                      className="bg-[var(--sp-accent)]"
                      style={{ width: `${(ciCounts.pass / ciTotalInSample) * 100}%` }}
                    />
                  ) : null}
                  {ciCounts.fail > 0 ? (
                    <div
                      className="bg-[var(--sp-rose-fg)]"
                      style={{ width: `${(ciCounts.fail / ciTotalInSample) * 100}%` }}
                    />
                  ) : null}
                  {ciCounts.pending > 0 ? (
                    <div
                      className="bg-[var(--sp-amber-fg)]"
                      style={{ width: `${(ciCounts.pending / ciTotalInSample) * 100}%` }}
                    />
                  ) : null}
                  {ciCounts.neutral + ciCounts.none > 0 ? (
                    <div
                      className="bg-[var(--sp-text-faint)]"
                      style={{
                        width: `${((ciCounts.neutral + ciCounts.none) / ciTotalInSample) * 100}%`,
                      }}
                    />
                  ) : null}
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--sp-text-muted)] tabular-nums">
                  <span>
                    Pass: <strong className="text-[var(--sp-text)]">{ciCounts.pass}</strong> · Fail:{' '}
                    <strong className="text-[var(--sp-text)]">{ciCounts.fail}</strong> · Pending:{' '}
                    <strong className="text-[var(--sp-text)]">{ciCounts.pending}</strong> · None:{' '}
                    <strong className="text-[var(--sp-text)]">
                      {ciCounts.neutral + ciCounts.none}
                    </strong>
                  </span>
                  {m.ciPassRatePct.evidenceIds.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          title: m.ciPassRatePct.label,
                          subtitle: `${m.ciPassRatePct.provenance} · n = ${m.ciPassRatePct.sampleSize}`,
                          metric: m.ciPassRatePct,
                          evidenceType: 'pull_requests',
                          evidenceIds: m.ciPassRatePct.evidenceIds,
                        })
                      }
                      className="font-semibold text-[var(--sp-accent)] hover:underline"
                    >
                      Inspect PR checks
                    </button>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="mt-3 text-xs text-[var(--sp-text-muted)]">
                No enriched check runs recorded in this window.
              </p>
            )}

            <div className="mt-4 border-t border-[var(--sp-border-rule)] pt-4">
              <h4 className="text-xs font-bold text-[var(--sp-text)]">
                Sampled Review Rigor (Latest ≤15 Merged PRs)
              </h4>
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                {(
                  [
                    {
                      key: 'self-merged',
                      label: 'Sampled Self-Merged PR Rate',
                      metric: m.selfMergedPrRatePct,
                      fallbackBoundary:
                        'Share of sampled merged PRs where authorLogin matches mergedByLogin.',
                    },
                    {
                      key: 'zero-comment',
                      label: 'Zero-Comment Sampled Merges',
                      metric: m.uncommentedMergeRatePct,
                      fallbackBoundary:
                        'Share of sampled merged PRs merged with zero issue comments and zero inline review comments.',
                    },
                  ] as const
                ).map((item) => {
                  const metric = item.metric;
                  const hasSample =
                    Boolean(metric) &&
                    metric?.status !== 'no_data' &&
                    metric?.status !== 'unavailable';
                  const canTrace = Boolean(metric) && (metric?.evidenceIds.length ?? 0) > 0;

                  return (
                    <div
                      key={item.key}
                      className="flex flex-col justify-between rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/45 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--sp-text-muted)]">
                          {item.label}
                        </span>
                        <ProvenanceBadge
                          iconOnly
                          provenance={metric?.provenance ?? 'Observed (Sampled)'}
                          dataSource={
                            metric?.dataSource ??
                            'Individual PR detail enrichment capped at latest 15 merged PRs'
                          }
                          boundaryDefinition={metric?.boundaryDefinition ?? item.fallbackBoundary}
                          sampleSize={metric?.sampleSize}
                          labelContext={item.label}
                        />
                      </div>

                      <p
                        className={`mt-1.5 tabular-nums ${
                          hasSample
                            ? 'font-display text-xl font-extrabold text-[var(--sp-text)]'
                            : 'font-mono text-xs font-semibold text-[var(--sp-text-muted)]'
                        }`}
                      >
                        {hasSample && metric ? metric.displayValue : 'Sync to sample'}
                      </p>

                      <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-[var(--sp-text-faint)] tabular-nums">
                        <span>
                          {hasSample && metric ? `n = ${metric.sampleSize}` : 'Awaiting PR sample'}
                        </span>
                        {canTrace && metric ? (
                          <button
                            type="button"
                            onClick={() =>
                              onInspectEvidence({
                                title: metric.label,
                                subtitle: `${metric.provenance} · n = ${metric.sampleSize}`,
                                metric,
                                evidenceType: 'pull_requests',
                                evidenceIds: metric.evidenceIds,
                              })
                            }
                            className="inline-flex min-h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-full bg-[var(--sp-accent-soft)] px-2 py-0.5 font-semibold text-[var(--sp-accent)] transition-colors hover:bg-[var(--sp-brand)] hover:text-[var(--sp-brand-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sp-accent)]"
                          >
                            <span>Trace</span>
                            <ArrowUpRightIcon size={10} weight="bold" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section aria-label="Repository hygiene checklist" className="sp-card p-5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListChecksIcon size={17} className="text-[var(--sp-accent)]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
                  Repository Hygiene Checklist
                </h3>
              </div>

              {verification?.communityProfile.status === 'fork_na' ? (
                <span className="sp-tone-amber rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
                  N/A (Fork)
                </span>
              ) : verification?.communityProfile.status === 'available' ? (
                <span className="sp-tone-emerald rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                  {verification.communityProfile.healthPercentage ?? 0}% health
                </span>
              ) : null}
            </div>

            {verification?.communityProfile.status === 'fork_na' ? (
              <p className="mt-3 rounded-xl border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)]/60 p-3.5 text-xs text-[var(--sp-text-muted)]">
                GitHub&apos;s <code className="font-mono">/community/profile</code> endpoint does
                not return community health data for forked repositories.
              </p>
            ) : hygieneItems.length > 0 ? (
              <div className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {hygieneItems.map((item) => (
                  <div
                    key={item.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold ${
                      item.present
                        ? 'sp-tone-emerald'
                        : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 text-[var(--sp-text-muted)]'
                    }`}
                  >
                    {item.present ? (
                      <CheckIcon size={13} weight="bold" className="flex-none" aria-hidden="true" />
                    ) : (
                      <XIcon size={13} className="flex-none opacity-60" aria-hidden="true" />
                    )}
                    <span className="truncate font-mono text-[11px]">{item.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--sp-text-muted)]">
                {isLoadingVerification
                  ? 'Checking community profile…'
                  : 'Community profile unavailable.'}
              </p>
            )}
          </section>
        </div>
      </div>

      <section aria-label="Code ownership and automation signals" className="sp-card p-5">
        <h3 className="font-display text-sm font-bold text-[var(--sp-text)]">
          Code Ownership &amp; Automation Signals
        </h3>
        <div className="mt-3.5 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/45 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sp-text-silver)]">
              <ShieldCheckIcon size={15} className="text-[var(--sp-accent)]" aria-hidden="true" />
              <span>CODEOWNERS</span>
            </div>
            <p className="mt-2 font-mono text-sm font-bold text-[var(--sp-text)]">
              {verification?.codeowners.present === true
                ? `Present (${verification.codeowners.path})`
                : verification?.codeowners.present === false
                  ? 'Not detected'
                  : 'Not checked'}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/45 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sp-text-silver)]">
              <RobotIcon size={15} className="text-[var(--sp-accent)]" aria-hidden="true" />
              <span>Bot Automation PR Share</span>
            </div>
            <p className="mt-2 font-mono text-sm font-bold text-[var(--sp-text)] tabular-nums">
              {botPct !== null ? `${botPct}% of merged PRs` : '0%'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--sp-text-muted)]">
              Dependabot, Renovate, and <code className="font-mono">[bot]</code> accounts
            </p>
          </div>

          <div className="rounded-xl border border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/45 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--sp-text-silver)]">
              <ShieldIcon size={15} className="text-[var(--sp-accent)]" aria-hidden="true" />
              <span>Default Branch Rule Signal</span>
            </div>
            <p className="mt-2 font-mono text-sm font-bold text-[var(--sp-text)]">
              {verification?.branchProtection.defaultBranchProtected === true
                ? 'Protected'
                : verification?.branchProtection.defaultBranchProtected === false
                  ? 'Unprotected (public metadata)'
                  : 'Requires maintainer scope'}
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--sp-text-muted)]">
              <LockIcon size={11} aria-hidden="true" />
              <span>Detailed rule sets &amp; Dependabot alerts require admin token</span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
