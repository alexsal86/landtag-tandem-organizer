import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";

/** Scrolls one viewport at a time without splitting or remounting editor content. */
export function DaySlipPages({ children }: { children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;
    const measure = () => {
      if (!viewport.clientHeight) {
        setRemaining(0);
        return;
      }
      const bottom = viewport.getBoundingClientRect().top + viewport.clientHeight;
      const lines = content.querySelectorAll<HTMLElement>(".day-slip-item");
      setRemaining(Array.from(lines).filter(line => {
        const rect = line.getBoundingClientRect();
        return rect.height > 0 && rect.bottom > bottom + 1 && line.textContent?.trim();
      }).length);
    };
    const resize = new ResizeObserver(measure);
    resize.observe(viewport);
    resize.observe(content);
    const mutations = new MutationObserver(measure);
    mutations.observe(content, { subtree: true, childList: true, characterData: true, attributeFilter: ["open"] });
    viewport.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      mutations.disconnect();
      viewport.removeEventListener("scroll", measure);
    };
  }, []);

  const turn = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.scrollBy({
      top: viewport.clientHeight,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div ref={viewportRef} data-day-slip-viewport="true" className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
        <div ref={contentRef} className="relative flex min-h-full flex-col">{children}</div>
      </div>
      {remaining > 0 && (
        <button type="button" data-day-slip-more-lines="true" onClick={turn} className="absolute bottom-2 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-background px-3 py-1 text-xs text-muted-foreground shadow-md hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowDown className="size-3" aria-hidden="true" />
          {remaining} {remaining === 1 ? "weitere Zeile" : "weitere Zeilen"}
        </button>
      )}
    </div>
  );
}
