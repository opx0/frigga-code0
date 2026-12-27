import { CaretLeftIcon, CaretRightIcon } from './icons.ts';

interface PaginationBarProps {
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}

export function PaginationBar({ page, totalPages, onPageChange }: PaginationBarProps) {
  if (totalPages <= 1) return null;

  return (
    <div className="mt-3 flex items-center justify-between text-xs text-[var(--sp-text-muted)] tabular-nums">
      <span>
        Page {page} of {totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="sp-btn sp-btn-secondary"
        >
          <CaretLeftIcon size={12} weight="bold" aria-hidden="true" />
          <span>Prev</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          className="sp-btn sp-btn-secondary"
        >
          <span>Next</span>
          <CaretRightIcon size={12} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
