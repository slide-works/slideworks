// What a page that throws shows, in place of a blank screen.
export function PageError() {
  return (
    <main className="grid grid-cols-1 justify-items-start gap-4 p-6">
      <p role="alert" className="text-base font-bold text-ink">
        Something went wrong.
      </p>
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </main>
  );
}
