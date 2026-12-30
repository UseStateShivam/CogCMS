'use client';

import { useEffect, useRef, useState } from 'react';
import { evaluateAssistantInput } from '@/lib/writing-assistant/engine';
import type { AssistantFinding, AssistantInput, AssistantReport } from '@/lib/writing-assistant/types';

export const ASSISTANT_DEBOUNCE_MS = 300;

export interface WritingAssistantPanelProps {
  isOpen: boolean;
  onClose: () => void;
  input: AssistantInput;
  onFocusField: (targetField: string) => void;
}

const SEVERITY_META = {
  error: {
    label: 'Errors',
    badge: 'bg-orange-600 text-white border-orange-600',
    card: 'border-orange-600 bg-orange-600 hover:bg-orange-700',
    dot: 'bg-white',
    text: 'text-white',
    hint: 'text-orange-50',
    fieldChip: 'border-white/30 bg-white/15 text-white',
  },
  warning: {
    label: 'Warnings',
    badge: 'bg-orange-50 text-orange-800 border-orange-200',
    card: 'border-stone-200 border-l-2 border-l-orange-400 bg-white hover:border-stone-300 hover:bg-stone-50',
    dot: 'bg-orange-400',
    text: 'text-stone-900',
    hint: 'text-stone-500',
    fieldChip: 'border-stone-200 bg-stone-50 text-stone-500',
  },
  pass: {
    label: 'Passed',
    badge: 'bg-white text-stone-600 border-stone-200',
    card: 'border-stone-200 bg-stone-50/70 hover:bg-stone-100/70',
    dot: 'bg-stone-400',
    text: 'text-stone-700',
    hint: 'text-stone-500',
    fieldChip: 'border-stone-200 bg-stone-50 text-stone-500',
  },
} as const;

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  slug: 'URL slug',
  excerpt: 'Excerpt',
  description: 'Description',
  summary: 'Summary',
  content: 'Body content',
  imageUrl: 'Cover image',
  imageAlt: 'Cover image alt',
  metaTitle: 'Meta title',
  metaDescription: 'Meta description',
  question: 'Question',
  answer: 'Answer',
  version: 'Version',
  date: 'Release date',
  startAt: 'Start time',
  endAt: 'End time',
  timeZone: 'Time zone',
  format: 'Event format',
  location: 'Location',
  onlineUrl: 'Online URL',
};

function FindingItem({
  finding,
  onFocusField,
}: {
  finding: AssistantFinding;
  onFocusField: (targetField: string) => void;
}) {
  const styles = finding.severity === 'skipped' ? null : SEVERITY_META[finding.severity];
  const isSkipped = styles === null;
  const fieldLabel = FIELD_LABELS[finding.targetField] ?? finding.targetField;

  return (
    <li>
      <button
        type="button"
        onClick={() => onFocusField(finding.targetField)}
        className={`w-full cursor-pointer rounded-lg border px-3 py-2.5 text-left transition-colors ${
          isSkipped
            ? 'border-dashed border-stone-200 bg-white text-stone-500 hover:border-stone-300 hover:bg-stone-50'
            : styles.card
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            {isSkipped ? (
              <span
                aria-hidden="true"
                className="mt-1.5 h-2 w-2 shrink-0 rounded-[1px] border border-stone-300 bg-stone-100"
              />
            ) : finding.severity === 'pass' ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500"
              >
                <path d="M3.5 8.5L6.5 11.5L12.5 4.5" />
              </svg>
            ) : (
              <span
                aria-hidden="true"
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`}
              />
            )}
            <span
              className={`text-xs font-medium leading-snug ${
                isSkipped ? 'text-stone-500' : styles.text
              }`}
            >
              {finding.message}
            </span>
          </div>
          <span
            className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
              isSkipped ? 'border-stone-200 bg-stone-50 text-stone-500' : styles.fieldChip
            }`}
          >
            {fieldLabel}
          </span>
        </div>
        {finding.hint && (
          <p
            className={`mt-1 pl-4 text-[11px] leading-relaxed ${
              isSkipped ? 'text-stone-500' : styles.hint
            }`}
          >
            {finding.hint}
          </p>
        )}
      </button>
    </li>
  );
}

export function WritingAssistantPanel({
  isOpen,
  onClose,
  input,
  onFocusField,
}: WritingAssistantPanelProps) {
  const [report, setReport] = useState<AssistantReport | null>(null);
  const [scrollArrow, setScrollArrow] = useState<'none' | 'down' | 'up'>('none');
  const asideRef = useRef<HTMLElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lastScrollTopRef = useRef(0);
  const scrollDirectionRef = useRef<'down' | 'up'>('down');
  const isAutoScrollingRef = useRef(false);
  const scrollEndTimerRef = useRef<number | null>(null);
  const scrollArrowRef = useRef<'none' | 'down' | 'up'>('none');
  const pendingArrowRef = useRef<'none' | 'down' | 'up' | null>(null);
  const arrowSwapTimerRef = useRef<number | null>(null);

  const setArrowImmediately = (next: 'none' | 'down' | 'up') => {
    if (arrowSwapTimerRef.current !== null) {
      window.clearTimeout(arrowSwapTimerRef.current);
      arrowSwapTimerRef.current = null;
    }
    pendingArrowRef.current = null;
    scrollArrowRef.current = next;
    setScrollArrow(next);
  };

  const transitionScrollArrow = (next: 'none' | 'down' | 'up') => {
    if (pendingArrowRef.current === next) return;
    const current = scrollArrowRef.current;
    if (pendingArrowRef.current === null && current === next) return;

    if (arrowSwapTimerRef.current !== null) {
      window.clearTimeout(arrowSwapTimerRef.current);
      arrowSwapTimerRef.current = null;
    }

    // Fade the outgoing arrow out before fading the opposite arrow in on manual scroll.
    if (current !== 'none' && next !== 'none') {
      scrollArrowRef.current = 'none';
      pendingArrowRef.current = next;
      setScrollArrow('none');
      arrowSwapTimerRef.current = window.setTimeout(() => {
        arrowSwapTimerRef.current = null;
        pendingArrowRef.current = null;
        scrollArrowRef.current = next;
        setScrollArrow(next);
      }, 180);
      return;
    }

    pendingArrowRef.current = null;
    scrollArrowRef.current = next;
    setScrollArrow(next);
  };

  const resolveScrollArrow = (scroller: HTMLDivElement): 'none' | 'down' | 'up' => {
    const { scrollTop, scrollHeight, clientHeight } = scroller;
    if (scrollHeight <= clientHeight + 2) return 'none';
    if (scrollTop <= 2) {
      scrollDirectionRef.current = 'down';
      return 'down';
    }
    if (scrollTop + clientHeight >= scrollHeight - 2) {
      scrollDirectionRef.current = 'up';
      return 'up';
    }
    return scrollDirectionRef.current;
  };

  const finishAutoScroll = () => {
    if (scrollEndTimerRef.current !== null) {
      window.clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = null;
    }
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    isAutoScrollingRef.current = false;
    lastScrollTopRef.current = scroller.scrollTop;
    setArrowImmediately(resolveScrollArrow(scroller));
  };

  const scrollPanelTo = (target: 'top' | 'bottom') => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    if (scrollEndTimerRef.current !== null) {
      window.clearTimeout(scrollEndTimerRef.current);
      scrollEndTimerRef.current = null;
    }

    isAutoScrollingRef.current = true;
    scrollDirectionRef.current = target === 'bottom' ? 'up' : 'down';
    setArrowImmediately('none');
    scroller.scrollTo({
      top: target === 'bottom' ? scroller.scrollHeight : 0,
      behavior: 'smooth',
    });

    // Fallback for browsers without scrollend (or if scroll is already at target).
    scrollEndTimerRef.current = window.setTimeout(finishAutoScroll, 150);
  };

  useEffect(() => {
    if (!isOpen) return;
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    const updateScrollState = () => {
      const { scrollTop, scrollHeight, clientHeight } = scroller;
      const canScroll = scrollHeight > clientHeight + 2;

      if (isAutoScrollingRef.current) {
        if (scrollEndTimerRef.current !== null) {
          window.clearTimeout(scrollEndTimerRef.current);
        }
        scrollEndTimerRef.current = window.setTimeout(finishAutoScroll, 150);
        return;
      }

      if (!canScroll) {
        transitionScrollArrow('none');
        lastScrollTopRef.current = scrollTop;
        return;
      }

      const prevTop = lastScrollTopRef.current;
      if (scrollTop > prevTop) {
        scrollDirectionRef.current = 'down';
      } else if (scrollTop < prevTop) {
        scrollDirectionRef.current = 'up';
      }
      lastScrollTopRef.current = scrollTop;
      transitionScrollArrow(resolveScrollArrow(scroller));
    };

    const rafId = window.requestAnimationFrame(updateScrollState);
    scroller.addEventListener('scroll', updateScrollState, { passive: true });
    scroller.addEventListener('scrollend', finishAutoScroll);
    window.addEventListener('resize', updateScrollState);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(scroller);
      if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (scrollEndTimerRef.current !== null) {
        window.clearTimeout(scrollEndTimerRef.current);
        scrollEndTimerRef.current = null;
      }
      if (arrowSwapTimerRef.current !== null) {
        window.clearTimeout(arrowSwapTimerRef.current);
        arrowSwapTimerRef.current = null;
      }
      pendingArrowRef.current = null;
      isAutoScrollingRef.current = false;
      scroller.removeEventListener('scroll', updateScrollState);
      scroller.removeEventListener('scrollend', finishAutoScroll);
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
    };
  }, [isOpen, report]);

  useEffect(() => {
    if (!isOpen) return;
    const aside = asideRef.current;
    if (!aside) return;

    // Prevent wheel scrolling over the panel from chaining to the page behind,
    // while leaving scrolling outside the panel untouched.
    const handleWheel = (event: WheelEvent) => {
      const scroller = scrollContainerRef.current;
      if (!scroller || !scroller.contains(event.target as Node)) {
        event.preventDefault();
        return;
      }

      const { scrollTop, scrollHeight, clientHeight } = scroller;
      const canScroll = scrollHeight > clientHeight;
      const atTop = scrollTop <= 0 && event.deltaY < 0;
      const atBottom = scrollTop + clientHeight >= scrollHeight - 1 && event.deltaY > 0;
      if (!canScroll || atTop || atBottom) {
        event.preventDefault();
      }
    };

    aside.addEventListener('wheel', handleWheel, { passive: false });
    return () => aside.removeEventListener('wheel', handleWheel);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const timer = window.setTimeout(() => {
      setReport(evaluateAssistantInput(input));
    }, ASSISTANT_DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [isOpen, input]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && asideRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const grouped = {
    error: report?.findings.filter((f) => f.severity === 'error') ?? [],
    warning: report?.findings.filter((f) => f.severity === 'warning') ?? [],
    pass: report?.findings.filter((f) => f.severity === 'pass') ?? [],
    skipped: report?.findings.filter((f) => f.severity === 'skipped') ?? [],
  };

  return (
    <aside
      ref={asideRef}
      role="complementary"
      aria-label="Writing Assistant"
      aria-hidden={!isOpen || undefined}
      inert={isOpen ? undefined : true}
      className={`overflow-hidden overscroll-contain bg-white transition-[width] duration-200 ease-out ${
        isOpen
          ? 'fixed inset-0 z-50 flex flex-col lg:static lg:z-auto lg:h-full lg:w-[420px] lg:shrink-0 lg:border-l lg:border-stone-200 xl:w-[480px]'
          : 'hidden lg:block lg:h-full lg:w-0 lg:shrink-0 lg:border-l-0 lg:pointer-events-none'
      }`}
    >
      {/* Keep inner width fixed so content slides smoothly instead of reflowing during transition. */}
      <div className="flex h-full w-full flex-col lg:w-[420px] xl:w-[480px]">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 pt-5 pb-4">
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-stone-900">Writing Assistant</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-stone-500">
              Live checks for SEO, structure, and clarity. Click any item to jump to its field, saving and publishing are never blocked.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-900"
          >
            Close
          </button>
        </div>

        {/* Summary counts exclude skipped checks so incomplete drafts aren't penalized or falsely passed. */}
        <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-5 py-3 text-xs">
          <span className={`rounded-md border px-2 py-1 font-semibold ${SEVERITY_META.error.badge}`}>
            {report?.counts.error ?? 0} Error{report?.counts.error === 1 ? '' : 's'}
          </span>
          <span className={`rounded-md border px-2 py-1 font-semibold ${SEVERITY_META.warning.badge}`}>
            {report?.counts.warning ?? 0} Warning{report?.counts.warning === 1 ? '' : 's'}
          </span>
          <span className={`rounded-md border px-2 py-1 font-semibold ${SEVERITY_META.pass.badge}`}>
            {report?.counts.pass ?? 0} Passed
          </span>
        </div>

        <div className="relative min-h-0 flex-1">
          <button
            type="button"
            aria-label="Scroll to top"
            aria-hidden={scrollArrow !== 'up'}
            tabIndex={scrollArrow === 'up' ? 0 : -1}
            onClick={() => scrollPanelTo('top')}
            className={`absolute left-1/2 top-3 z-10 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-orange-600 text-white transition-[opacity,transform,background-color] duration-200 ease-out hover:bg-orange-700 ${
              scrollArrow === 'up'
                ? 'cursor-pointer translate-y-0 scale-100 opacity-100'
                : 'pointer-events-none -translate-y-1 scale-95 opacity-0'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5"
            >
              <path d="M8 12.5V3.5" />
              <path d="M4 7.5L8 3.5L12 7.5" />
            </svg>
          </button>

          <div
            ref={scrollContainerRef}
            className="h-full overflow-y-auto overscroll-contain px-5 py-4"
          >
            {!report ? (
              <p className="text-xs text-stone-500">Running content checks...</p>
            ) : (
              <div>
                {(['error', 'warning', 'pass'] as const).map((severity) =>
                  grouped[severity].length > 0 ? (
                    <section key={severity} className="mb-5 last:mb-0">
                      <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-500">
                        {SEVERITY_META[severity].label} ({grouped[severity].length})
                      </h3>
                      <ul className="space-y-2">
                        {grouped[severity].map((finding) => (
                          <FindingItem
                            key={`${finding.ruleId}:${finding.targetField}`}
                            finding={finding}
                            onFocusField={onFocusField}
                          />
                        ))}
                      </ul>
                    </section>
                  ) : null,
                )}

                {grouped.skipped.length > 0 && (
                  <section className="border-t border-stone-200 pt-4">
                    <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                      Not Evaluated ({grouped.skipped.length})
                    </h3>
                    <ul className="space-y-2">
                      {grouped.skipped.map((finding) => (
                        <FindingItem
                          key={`${finding.ruleId}:${finding.targetField}`}
                          finding={finding}
                          onFocusField={onFocusField}
                        />
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Scroll to bottom"
            aria-hidden={scrollArrow !== 'down'}
            tabIndex={scrollArrow === 'down' ? 0 : -1}
            onClick={() => scrollPanelTo('bottom')}
            className={`absolute bottom-3 left-1/2 z-10 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-orange-600 text-white transition-[opacity,transform,background-color] duration-200 ease-out hover:bg-orange-700 ${
              scrollArrow === 'down'
                ? 'cursor-pointer translate-y-0 scale-100 opacity-100'
                : 'pointer-events-none translate-y-1 scale-95 opacity-0'
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-3.5 w-3.5 rotate-180"
            >
              <path d="M8 12.5V3.5" />
              <path d="M4 7.5L8 3.5L12 7.5" />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  );
}
