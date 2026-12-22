export function Wordmark({
  onHome,
  compact = false,
}: {
  onHome?: () => void;
  compact?: boolean;
}) {
  return (
    <a
      href="/"
      aria-label="Tekkali home"
      onClick={(event) => {
        if (!onHome || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        event.preventDefault();
        onHome();
      }}
      className="inline-flex shrink-0 items-center gap-2.5 text-[15px] font-semibold tracking-[-0.025em] text-[#111214] transition-opacity hover:opacity-80"
    >
      {/* Crisp geometric municipal survey beacon emblem */}
      <span
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-white"
        style={{ backgroundColor: '#c23b22' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="h-[16px] w-[16px]" fill="none">
          <path
            d="M4 5.5H20V8.5H13.5V19H10.5V8.5H4V5.5Z"
            fill="currentColor"
          />
          <circle cx="18" cy="17.5" r="2" fill="currentColor" opacity="0.88" />
        </svg>
      </span>
      {!compact && (
        <span className="leading-none">
          Tekkali
          <span className="ml-1.5 hidden text-[11px] font-medium tracking-normal text-[#6e737d] sm:inline">
            Civic
          </span>
        </span>
      )}
    </a>
  );
}
