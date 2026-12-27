type Props = {
  page: number;
  pageSize: number;
  // The rows on the page shown, and everyone on every page.
  shown: number;
  total: number;
  onPage(page: number): void;
};

const COUNT = new Intl.NumberFormat('en');

// "51–100 of 1,234".
export function rangeOf({ page, pageSize, shown, total }: Omit<Props, 'onPage'>): string {
  const first = (page - 1) * pageSize + 1;
  return `${COUNT.format(first)}–${COUNT.format(first + shown - 1)} of ${COUNT.format(total)}`;
}

// Previous and Next under the people list. At either end the button stays focusable and does nothing, so pressing
// through to the last page doesn't drop focus.
export function AdminUsersPager(props: Props) {
  const { page, pageSize, total, onPage } = props;
  const last = Math.ceil(total / pageSize);
  const button = (testId: string, label: string, to: number) => {
    const off = to < 1 || to > last;
    return (
      <button
        type="button"
        data-testid={testId}
        aria-disabled={off || undefined}
        className="btn-ghost min-h-11 pointer-fine:md:min-h-0"
        onClick={() => !off && onPage(to)}
      >
        {label}
      </button>
    );
  };

  return (
    <nav aria-label="Pages of people" className="flex items-center justify-end gap-3">
      <span data-testid="admin-users-range" className="mr-auto font-mono text-meta text-ink-muted">
        {rangeOf(props)}
      </span>
      {button('admin-users-previous', 'Previous', page - 1)}
      {button('admin-users-next', 'Next', page + 1)}
    </nav>
  );
}
