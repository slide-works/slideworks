// The toast from useToast: one at a time, bottom right. The live region is always there, so a screen reader announces
// each new message; it holds nothing between toasts.
export function Toast({ message }: { message: string | null }) {
  return (
    <div role="status" className="pointer-events-none fixed right-4 bottom-4 z-20">
      {message !== null && (
        <p className="rounded-lg bg-ink px-3.5 py-2 text-meta text-white shadow-lg">{message}</p>
      )}
    </div>
  );
}
