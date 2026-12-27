import { PlusIcon, WarningIcon } from './icons.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { ApiClientError, shipTraceApi } from '../api/client.ts';
import type {
  EvaluatedObjective,
  ObjectiveComparator,
  ObjectiveMetricKey,
} from '../types/api.ts';

export interface ObjectiveMetricOption {
  key: ObjectiveMetricKey;
  label: string;
  defaultComparator: ObjectiveComparator;
  defaultTarget: string;
  unit: string;
}

export const OBJECTIVE_METRIC_OPTIONS: ReadonlyArray<ObjectiveMetricOption> = [
  {
    key: 'median_pr_cycle_time_hours',
    label: 'Median PR Cycle Time (hours)',
    defaultComparator: 'lte',
    defaultTarget: '24',
    unit: 'hours',
  },
  {
    key: 'release_interval_days',
    label: 'Median Release Interval (days)',
    defaultComparator: 'lte',
    defaultTarget: '14',
    unit: 'days',
  },
  {
    key: 'median_pr_size_lines',
    label: 'Median Sampled PR Size (lines)',
    defaultComparator: 'lte',
    defaultTarget: '250',
    unit: 'lines',
  },
  {
    key: 'ci_pass_rate_pct',
    label: 'Sampled CI Check Pass Rate (%)',
    defaultComparator: 'gte',
    defaultTarget: '90',
    unit: '%',
  },
  {
    key: 'top_contributor_share_pct',
    label: 'Top-1 Contributor Bus Factor Share (%)',
    defaultComparator: 'lte',
    defaultTarget: '50',
    unit: '%',
  },
];

function findMetricOption(raw: string): ObjectiveMetricOption | undefined {
  return OBJECTIVE_METRIC_OPTIONS.find((opt) => opt.key === raw);
}

function parseComparator(raw: string): ObjectiveComparator | null {
  if (raw === 'lte' || raw === 'gte') return raw;
  return null;
}

interface CreateObjectiveFormProps {
  repositoryId: string;
  objectives: EvaluatedObjective[];
  variant: 'inline' | 'modal';
  onCreated?: () => void;
  onCancel?: () => void;
}

export function CreateObjectiveForm({
  repositoryId,
  objectives,
  variant,
  onCreated,
  onCancel,
}: CreateObjectiveFormProps) {
  const queryClient = useQueryClient();
  const idPrefix = useId();

  const usedMetricKeys = new Set(objectives.map((o) => o.metricKey));
  const firstUnused = OBJECTIVE_METRIC_OPTIONS.find((opt) => !usedMetricKeys.has(opt.key));

  const [selectedOption, setSelectedOption] = useState<ObjectiveMetricOption>(
    () => firstUnused ?? OBJECTIVE_METRIC_OPTIONS[0]!,
  );
  const [comparatorOverride, setComparatorOverride] = useState<{
    forKey: ObjectiveMetricKey;
    value: ObjectiveComparator;
  } | null>(null);
  const [targetOverride, setTargetOverride] = useState<{
    forKey: ObjectiveMetricKey;
    value: string;
  } | null>(null);
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const activeOption =
    usedMetricKeys.has(selectedOption.key) && firstUnused ? firstUnused : selectedOption;
  const comparator =
    comparatorOverride?.forKey === activeOption.key
      ? comparatorOverride.value
      : activeOption.defaultComparator;
  const targetValue =
    targetOverride?.forKey === activeOption.key
      ? targetOverride.value
      : activeOption.defaultTarget;

  const createMutation = useMutation({
    mutationFn: () =>
      shipTraceApi.createObjective(repositoryId, {
        metricKey: activeOption.key,
        label: label.trim() || undefined,
        targetValue: Number(targetValue),
        comparator,
        notes: notes.trim(),
      }),
    onSuccess: async () => {
      setLabel('');
      setNotes('');
      setComparatorOverride(null);
      setTargetOverride(null);
      setFormError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['analytics', repositoryId] }),
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
      ]);
      onCreated?.();
    },
    onError: (err) => {
      setFormError(err instanceof ApiClientError ? err.message : 'Failed to create objective.');
    },
  });

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    if (usedMetricKeys.has(activeOption.key)) {
      setFormError('An objective already exists for this metric. Edit the existing rule instead.');
      return;
    }
    const parsed = Number(targetValue);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setFormError('Target value must be a positive number.');
      return;
    }
    createMutation.mutate();
  };

  if (firstUnused === undefined) {
    return (
      <div className={variant === 'modal' ? 'mt-4 space-y-4' : 'mt-2'}>
        <p className="text-xs text-[var(--sp-text-muted)]">
          All five supported metrics already have active delivery objectives. Edit or remove an
          existing rule to modify thresholds.
        </p>
        {variant === 'modal' && onCancel ? (
          <div className="flex justify-end">
            <button type="button" onClick={onCancel} className="sp-btn sp-btn-secondary">
              Close
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  const metricId = `${idPrefix}-metric`;
  const ruleId = `${idPrefix}-rule`;
  const targetId = `${idPrefix}-target`;
  const labelId = `${idPrefix}-label`;
  const notesId = `${idPrefix}-notes`;

  const errorBanner = formError ? (
    <div
      role="alert"
      className="sp-tone-rose flex items-start gap-2 rounded-lg border px-3 py-2 text-xs font-semibold"
    >
      <WarningIcon size={14} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
      <span>{formError}</span>
    </div>
  ) : null;

  const metricField = (
    <div className={variant === 'inline' ? 'sm:col-span-2' : undefined}>
      <label htmlFor={metricId} className="block text-xs font-semibold text-[var(--sp-text-silver)]">
        Metric
      </label>
      <select
        id={metricId}
        value={activeOption.key}
        onChange={(e) => {
          const next = findMetricOption(e.target.value);
          if (next) {
            setSelectedOption(next);
            setFormError(null);
          }
        }}
        className="sp-input mt-1.5"
      >
        {OBJECTIVE_METRIC_OPTIONS.map((opt) => {
          const alreadyUsed = usedMetricKeys.has(opt.key);
          return (
            <option key={opt.key} value={opt.key} disabled={alreadyUsed}>
              {opt.label}
              {alreadyUsed ? ' (already set)' : ''}
            </option>
          );
        })}
      </select>
    </div>
  );

  const ruleField = (
    <div>
      <label htmlFor={ruleId} className="block text-xs font-semibold text-[var(--sp-text-silver)]">
        Rule
      </label>
      <select
        id={ruleId}
        value={comparator}
        onChange={(e) => {
          const parsed = parseComparator(e.target.value);
          if (parsed) {
            setComparatorOverride({ forKey: activeOption.key, value: parsed });
          }
        }}
        className="sp-input mt-1.5"
      >
        <option value="lte">At or below (≤)</option>
        <option value="gte">At or above (≥)</option>
      </select>
    </div>
  );

  const targetField = (
    <div>
      <label htmlFor={targetId} className="block text-xs font-semibold text-[var(--sp-text-silver)]">
        Target Threshold {variant === 'inline' ? <span aria-hidden="true">*</span> : null}
      </label>
      <input
        id={targetId}
        type="number"
        step="any"
        min="0.01"
        required
        value={targetValue}
        onChange={(e) =>
          setTargetOverride({ forKey: activeOption.key, value: e.target.value })
        }
        className="sp-input mt-1.5 font-mono tabular-nums"
      />
    </div>
  );

  const labelField = (
    <div>
      <label htmlFor={labelId} className="block text-xs font-semibold text-[var(--sp-text-silver)]">
        Custom Label (optional)
      </label>
      <input
        id={labelId}
        type="text"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder={variant === 'modal' ? 'e.g. Fast maintainer turnaround' : 'e.g. Fast core review'}
        className="sp-input mt-1.5"
      />
    </div>
  );

  const notesField = (
    <div>
      <label htmlFor={notesId} className="block text-xs font-semibold text-[var(--sp-text-silver)]">
        Context Note (optional)
      </label>
      <input
        id={notesId}
        type="text"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Why this threshold matters for the team"
        className="sp-input mt-1.5"
      />
    </div>
  );

  if (variant === 'modal') {
    return (
      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
        {errorBanner}
        {metricField}
        <div className="grid grid-cols-2 gap-3">
          {ruleField}
          {targetField}
        </div>
        {labelField}
        {notesField}
        <div className="mt-5 flex justify-end gap-2 pt-1">
          {onCancel ? (
            <button type="button" onClick={onCancel} className="sp-btn sp-btn-secondary">
              Cancel
            </button>
          ) : null}
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="sp-btn sp-btn-primary"
          >
            {createMutation.isPending ? 'Saving…' : 'Save Objective'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} aria-label="Add delivery objective" className="mt-3.5 space-y-3">
      {errorBanner}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metricField}
        {ruleField}
        {targetField}
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        {labelField}
        {notesField}
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="sp-btn sp-btn-primary min-h-10"
        >
          <PlusIcon size={14} className="flex-none" aria-hidden="true" />
          <span>{createMutation.isPending ? 'Adding…' : 'Add Objective'}</span>
        </button>
      </div>
    </form>
  );
}
