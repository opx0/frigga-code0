import { CheckCircleIcon, MinusCircleIcon, WarningIcon } from './icons.ts';
import type { MomentumDelta } from '../types/api.ts';

interface MomentumBadgeProps {
  momentum: MomentumDelta | null | undefined;
  metricStatus?: string;
  showWindowLabel?: boolean;
  showInsufficient?: boolean;
}

export function MomentumBadge({
  momentum,
  metricStatus,
  showWindowLabel = true,
  showInsufficient = false,
}: MomentumBadgeProps) {
  if (!momentum) {
    return null;
  }

  if (momentum.direction === 'insufficient') {
    if (!showInsufficient || metricStatus !== 'ok') {
      return null;
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[var(--sp-text-muted)]">
        <MinusCircleIcon size={11} aria-hidden="true" />
        <span>Insufficient prior sample</span>
      </span>
    );
  }

  const deltaText =
    momentum.percentDelta !== null
      ? `${momentum.percentDelta > 0 ? '+' : ''}${momentum.percentDelta}%`
      : momentum.absoluteDelta !== null
        ? `${momentum.absoluteDelta > 0 ? '+' : ''}${momentum.absoluteDelta}`
        : null;

  if (!deltaText) {
    return null;
  }

  const toneClass =
    momentum.direction === 'improved'
      ? 'sp-tone-emerald'
      : momentum.direction === 'regressed'
        ? 'sp-tone-rose'
        : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]';

  const DirectionIcon =
    momentum.direction === 'improved'
      ? CheckCircleIcon
      : momentum.direction === 'regressed'
        ? WarningIcon
        : MinusCircleIcon;

  const directionLabel =
    momentum.direction === 'improved'
      ? 'Improved'
      : momentum.direction === 'regressed'
        ? 'Regressed'
        : 'Flat';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums ${toneClass}`}
    >
      <DirectionIcon size={11} weight="fill" aria-hidden="true" />
      <span className="sr-only">{directionLabel}: </span>
      <span>
        {deltaText}
        {showWindowLabel ? ` ${momentum.windowLabel}` : ''}
      </span>
    </span>
  );
}
