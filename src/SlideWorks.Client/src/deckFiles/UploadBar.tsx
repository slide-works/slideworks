type UploadBarProps = {
  // The file on its way.
  name: string;
  percent: number;
};

// Drawn here, not a <progress>: the reset's border makes Chromium drop the native look, and with it the accent colour.
export function UploadBar({ name, percent }: UploadBarProps) {
  return (
    <div
      role="progressbar"
      aria-label={`Uploading ${name}`}
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-1.5 w-full overflow-hidden rounded-full bg-edge"
    >
      <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
    </div>
  );
}
