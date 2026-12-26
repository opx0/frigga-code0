import {
  CheckCircleIcon,
  EyeIcon,
  FlaskIcon,
  type Icon,
  InfoIcon,
  LockIcon,
  ShieldWarningIcon,
} from './icons.ts';
import { useId } from 'react';
import type { ProvenanceLabel } from '../types/api.ts';

interface ProvenanceBadgeProps {
  provenance: ProvenanceLabel;
  dataSource: string;
  boundaryDefinition: string;
  sampleSize?: number;
  labelContext?: string;
  iconOnly?: boolean;
}

export const PROVENANCE_STYLES: Record<ProvenanceLabel, { toneClass: string; icon: Icon }> = {
  Observed: {
    toneClass: 'sp-tone-emerald',
    icon: EyeIcon,
  },
  'Observed (Sampled)': {
    toneClass: 'sp-tone-sky',
    icon: FlaskIcon,
  },
  'Heuristic / Annotated': {
    toneClass: 'sp-tone-amber',
    icon: ShieldWarningIcon,
  },
  'Observed / Annotated': {
    toneClass: 'sp-tone-indigo',
    icon: CheckCircleIcon,
  },
  'Requires Deployment Telemetry': {
    toneClass:
      'border-[var(--sp-border-strong)] bg-[var(--sp-surface)] text-[var(--sp-text-silver)]',
    icon: LockIcon,
  },
};

export function ProvenanceBadge({
  provenance,
  dataSource,
  boundaryDefinition,
  sampleSize,
  labelContext,
  iconOnly = false,
}: ProvenanceBadgeProps) {
  const tipId = useId();
  const config = PROVENANCE_STYLES[provenance];
  const BadgeIcon = config.icon;

  return (
    <span className="inline-flex flex-nowrap items-center gap-1.5">
      {!iconOnly ? (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5 whitespace-nowrap ${config.toneClass}`}
        >
          <BadgeIcon size={13} weight="fill" className="flex-none" aria-hidden="true" />
          <span>{provenance}</span>
        </span>
      ) : null}

      <button
        type="button"
        aria-label={`Measurement boundary and provenance for ${labelContext ?? provenance}`}
        aria-expanded="false"
        popoverTarget={tipId}
        popoverTargetAction="show"
        interestfor={tipId}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--sp-border-strong)] bg-[var(--sp-surface)] text-[var(--sp-text-muted)] transition-colors hover:border-[var(--sp-accent)] hover:text-[var(--sp-accent)]"
      >
        <InfoIcon size={14} className="flex-none" aria-hidden="true" />
      </button>

      <div id={tipId} role="tooltip" popover="hint" className="provenance-popover">
        <div className="flex items-center gap-1.5">
          <BadgeIcon
            size={14}
            weight="fill"
            className="flex-none text-[var(--sp-accent)]"
            aria-hidden="true"
          />
          <p className="font-semibold text-[var(--sp-text)]">{provenance}</p>
        </div>
        <p className="mt-1.5 text-xs text-[var(--sp-text-muted)]">
          <strong className="font-semibold text-[var(--sp-text-silver)]">Source:</strong>{' '}
          {dataSource}
        </p>
        {sampleSize !== undefined && (
          <p className="mt-1 text-xs text-[var(--sp-text-muted)] tabular-nums">
            <strong className="font-semibold text-[var(--sp-text-silver)]">Sample size:</strong>{' '}
            {sampleSize}
          </p>
        )}
        <p className="mt-2 border-t border-[var(--sp-border)] pt-2 text-xs text-[var(--sp-text-silver)]">
          {boundaryDefinition}
        </p>
      </div>
    </span>
  );
}
