import React from 'react';
import { ChevronDown, RefreshCw } from 'lucide-react';

/**
 * Reusable Admin Console Pagination Bar (`Showing X of Y` + `Show Next 3 More`).
 * Consumes design system CSS variables only (zero hardcoded colors).
 */
export function AdminPaginationBar({
  shown = 0,
  total = 0,
  hasMore = false,
  loading = false,
  step = 3,
  onLoadMore,
  onRefresh = null,
}) {
  const safeTotal = Math.max(Number(total) || 0, Number(shown) || 0);

  if (safeTotal === 0 && !onRefresh) return null;

  return (
    <div className="admin-list-footer">
      <span className="load-more-meta">
        Showing {shown} of {safeTotal}
      </span>
      <div className="services-cta-group">
        {hasMore && onLoadMore && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={onLoadMore}
          >
            <span>{loading ? 'Loading...' : 'Load More'}</span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        )}
        {onRefresh && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        )}
      </div>
    </div>
  );
}
