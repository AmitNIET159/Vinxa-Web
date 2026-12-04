import { cn } from "@/lib/utils";

interface VinxaLogoProps {
  className?: string;
  compact?: boolean;
}

export function VinxaLogo({ className, compact = false }: VinxaLogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div
        aria-hidden="true"
        className="flex h-9 w-9 items-center justify-center rounded-xl border border-ink/15 bg-ink text-ivory"
      >
        <div className="flex items-end gap-[3px]">
          <span className="h-2.5 w-[3px] rounded-full bg-ivory/80" />
          <span className="h-4 w-[3px] rounded-full bg-aqua" />
          <span className="h-3 w-[3px] rounded-full bg-lime" />
          <span className="h-2 w-[3px] rounded-full bg-ivory/80" />
        </div>
      </div>
      {!compact && (
        <div className="flex items-baseline gap-2">
          <span className="text-lg font-semibold tracking-tight text-ink">
            Vinxa Live
          </span>
          <span className="rounded-md border border-border bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-ink-muted uppercase">
            Web
          </span>
        </div>
      )}
    </div>
  );
}
