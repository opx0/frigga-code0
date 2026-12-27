import {
  CheckCircleIcon,
  MinusCircleIcon,
  PencilSimpleIcon,
  TargetIcon,
  TrashIcon,
  WarningIcon,
} from './icons.ts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiClientError, shipTraceApi } from '../api/client.ts';
import type { EvaluatedObjective } from '../types/api.ts';
import { CreateObjectiveForm } from './CreateObjectiveForm.tsx';

interface ObjectivesPanelProps {
  repositoryId: string;
  objectives: EvaluatedObjective[];
}

function formatObjectiveReadout(obj: EvaluatedObjective): string {
  const actualText =
    obj.actualValue !== null ? `${obj.actualValue} ${obj.unit}` : 'Unavailable';
  if (obj.delta === null) {
    return `Target ${obj.comparator === 'lte' ? '≤' : '≥'} ${obj.targetValue} ${obj.unit} · Actual ${actualText}`;
  }
  const margin = Math.abs(obj.delta);
  const qualifier =
    obj.status === 'pass' ? `${margin} ${obj.unit} headroom` : `${margin} ${obj.unit} over limit`;
  return `Target ${obj.comparator === 'lte' ? '≤' : '≥'} ${obj.targetValue} ${obj.unit} · Actual ${actualText} (${qualifier})`;
}

export function ObjectivesPanel({ repositoryId, objectives }: ObjectivesPanelProps) {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editTargetValue, setEditTargetValue] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const invalidateAnalytics = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['analytics', repositoryId] }),
      queryClient.invalidateQueries({ queryKey: ['repositories'] }),
    ]);
  };

  const updateMutation = useMutation({
    mutationFn: (objectiveId: string) =>
      shipTraceApi.updateObjective(repositoryId, objectiveId, {
        label: editLabel.trim(),
        targetValue: Number(editTargetValue),
        notes: editNotes.trim(),
      }),
    onSuccess: async () => {
      setEditingId(null);
      setActionError(null);
      setStatusMessage('Delivery objective updated.');
      await invalidateAnalytics();
      headingRef.current?.focus();
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to update objective.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (objectiveId: string) =>
      shipTraceApi.deleteObjective(repositoryId, objectiveId),
    onSuccess: async () => {
      setConfirmDeleteId(null);
      setActionError(null);
      setStatusMessage('Delivery objective deleted.');
      await invalidateAnalytics();
      headingRef.current?.focus();
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to delete objective.');
    },
  });

  const startEdit = (obj: EvaluatedObjective) => {
    setConfirmDeleteId(null);
    setEditingId(obj.id);
    setEditLabel(obj.label);
    setEditTargetValue(String(obj.targetValue));
    setEditNotes(obj.notes ?? '');
    setActionError(null);
  };

  const passCount = objectives.filter((o) => o.status === 'pass').length;
  const breachCount = objectives.filter((o) => o.status === 'breach').length;

  return (
    <section aria-labelledby="objectives-heading" className="sp-card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
        <div>
          <h2
            id="objectives-heading"
            ref={headingRef}
            tabIndex={-1}
            className="font-display flex items-center gap-2 text-lg font-bold tracking-[-0.015em] text-[var(--sp-text)] outline-none"
          >
            <TargetIcon
              size={19}
              className="flex-none text-[var(--sp-accent)]"
              aria-hidden="true"
            />
            <span>Delivery Objectives (Team-Owned Targets)</span>
          </h2>
          <p className="mt-1 max-w-[68ch] text-xs leading-relaxed text-[var(--sp-text-muted)]">
            Target rules saved in your workspace and evaluated live against your active filter
            window.
          </p>
        </div>

        {objectives.length > 0 ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
            <span className="sp-tone-emerald rounded-full border px-2.5 py-0.5">
              {passCount} pass
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 ${
                breachCount > 0
                  ? 'sp-tone-rose'
                  : 'border-[var(--sp-border)] bg-[var(--sp-surface-muted)] text-[var(--sp-text-muted)]'
              }`}
            >
              {breachCount} breach
            </span>
          </div>
        ) : null}
      </div>

      {statusMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="mx-5 mb-4 flex items-center justify-between gap-2 rounded-lg border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-3.5 py-2 text-xs font-medium text-[var(--sp-text)] sm:mx-6"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="min-h-8 px-2 text-xs font-semibold text-[var(--sp-accent)] hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="sp-tone-rose mx-5 mb-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold sm:mx-6"
        >
          <WarningIcon size={15} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      ) : null}

      {objectives.length === 0 ? (
        <p className="mx-5 mb-5 rounded-lg border border-dashed border-[var(--sp-border-strong)] bg-[var(--sp-surface-muted)] p-5 text-xs text-[var(--sp-text-muted)] sm:mx-6">
          No delivery objectives configured for this repository yet. Add one below to track Pass
          or Breach status.
        </p>
      ) : (
        <div className="divide-y divide-[var(--sp-border)] border-t border-[var(--sp-border)]">
          {objectives.map((obj) => (
            <div key={obj.id} className="px-5 py-4 sm:px-6">
              {editingId === obj.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    updateMutation.mutate(obj.id);
                  }}
                  className="space-y-3"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`edit-label-${obj.id}`}
                        className="block text-xs font-semibold text-[var(--sp-text-silver)]"
                      >
                        Objective Label
                      </label>
                      <input
                        id={`edit-label-${obj.id}`}
                        type="text"
                        required
                        value={editLabel}
                        onChange={(e) => setEditLabel(e.target.value)}
                        className="sp-input mt-1.5"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-target-${obj.id}`}
                        className="block text-xs font-semibold text-[var(--sp-text-silver)]"
                      >
                        Target Threshold ({obj.unit})
                      </label>
                      <input
                        id={`edit-target-${obj.id}`}
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={editTargetValue}
                        onChange={(e) => setEditTargetValue(e.target.value)}
                        className="sp-input mt-1.5 font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor={`edit-notes-${obj.id}`}
                      className="block text-xs font-semibold text-[var(--sp-text-silver)]"
                    >
                      Notes
                    </label>
                    <input
                      id={`edit-notes-${obj.id}`}
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="sp-input mt-1.5"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        headingRef.current?.focus();
                      }}
                      className="sp-btn sp-btn-secondary"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={updateMutation.isPending}
                      className="sp-btn sp-btn-primary"
                    >
                      {updateMutation.isPending ? 'Saving…' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {obj.status === 'pass' ? (
                        <span className="sp-tone-emerald inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold">
                          <CheckCircleIcon
                            size={12}
                            weight="fill"
                            className="flex-none"
                            aria-hidden="true"
                          />
                          <span>Pass</span>
                        </span>
                      ) : obj.status === 'breach' ? (
                        <span className="sp-tone-rose inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold">
                          <WarningIcon
                            size={12}
                            weight="fill"
                            className="flex-none"
                            aria-hidden="true"
                          />
                          <span>Breach</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--sp-border)] bg-[var(--sp-surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sp-text-muted)]">
                          <MinusCircleIcon size={12} className="flex-none" aria-hidden="true" />
                          <span>Insufficient data</span>
                        </span>
                      )}

                      <h3 className="text-sm font-bold text-[var(--sp-text)]">{obj.label}</h3>
                    </div>

                    <p className="mt-1.5 text-xs font-medium text-[var(--sp-text-muted)] tabular-nums">
                      {formatObjectiveReadout(obj)}
                    </p>

                    {obj.notes ? (
                      <p className="mt-1.5 text-xs text-[var(--sp-text-muted)]">{obj.notes}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {confirmDeleteId === obj.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="sp-btn sp-btn-secondary min-h-8 px-3 text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(obj.id)}
                          className="sp-btn sp-btn-danger min-h-8 px-3 text-xs"
                        >
                          {deleteMutation.isPending ? 'Deleting…' : 'Confirm delete'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(obj)}
                          aria-label={`Edit objective ${obj.label}`}
                          className="sp-btn sp-btn-secondary min-h-8 px-3 text-xs"
                        >
                          <PencilSimpleIcon size={13} className="flex-none" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(obj.id)}
                          aria-label={`Delete objective ${obj.label}`}
                          className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-[var(--sp-border-control)] bg-[var(--sp-surface)] text-[var(--sp-text-muted)] transition-colors hover:border-[var(--sp-rose-border)] hover:bg-[var(--sp-rose-bg)] hover:text-[var(--sp-rose-fg)]"
                        >
                          <TrashIcon size={14} className="flex-none" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-[var(--sp-border)] bg-[var(--sp-surface-muted)]/60 px-5 py-5 sm:px-6">
        <h3 className="text-sm font-bold text-[var(--sp-text)]">Add Delivery Objective</h3>
        <CreateObjectiveForm
          repositoryId={repositoryId}
          objectives={objectives}
          variant="inline"
          onCreated={() => {
            setActionError(null);
            setStatusMessage('Delivery objective added.');
          }}
        />
      </div>
    </section>
  );
}
