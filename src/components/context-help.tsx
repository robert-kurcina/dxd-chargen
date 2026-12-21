'use client';
import { useSessionView } from '@/hooks/use-session-view';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { arrow, autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react-dom';
import { CircleHelp, X } from 'lucide-react';

/** Keep essential actions inline. Use this for optional explanations and breakdowns. */
export default function ContextHelp({ title, children, preview, icon }: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  preview?: ReactNode;
}) {
  const id = useId();
  const [mode, setMode] = useState<'closed' | 'preview' | 'dialog'>('closed');
  useSessionView('help.' + title, () => mode === 'dialog' || undefined, open => {
    if (open) setMode('dialog');
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const { refs, floatingStyles, placement, middlewareData } = useFloating({
    placement: 'top', whileElementsMounted: autoUpdate,
    middleware: [offset(9), flip(), shift({ padding: 12 }), arrow({ element: tip, padding: 10 })],
  });
  useEffect(() => {
    if (mode === 'dialog') dialog.current?.showModal();
    if (mode !== 'preview') return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode('closed');
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [mode]);
  const hidePreview = () => setMode(current => current === 'preview' ? 'closed' : current);

  return <>
    {/* A native button inside a locked fieldset would disable help too. */}
    <span ref={refs.setReference} role="button" tabIndex={0} aria-label={`Help with ${title}`}
      aria-haspopup="dialog" aria-describedby={mode === 'preview' ? id : undefined}
      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full align-middle text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring print:hidden"
      onPointerEnter={event => {
        if (event.pointerType === 'mouse' && matchMedia('(hover: hover)').matches && mode === 'closed') setMode('preview');
      }}
      onFocus={() => { if (mode === 'closed') setMode('preview'); }} onPointerLeave={hidePreview} onBlur={hidePreview}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      onClick={event => { event.currentTarget.focus({ preventScroll: true }); setMode('dialog'); }}>
      {icon ?? <CircleHelp aria-hidden="true" className="size-4" />}
    </span>
    {mode === 'preview' && createPortal(
      <div ref={refs.setFloating} style={floatingStyles} role="tooltip" id={id}
        className="pointer-events-none z-[150] w-72 max-w-[90vw] rounded-lg bg-foreground p-3 text-left text-sm text-background shadow-lg">
        <strong className="mb-1 block">{title}</strong>
        {preview ?? children}
        <span ref={tip} className="absolute size-3 rotate-45 bg-foreground"
          style={{ left: middlewareData.arrow?.x, [placement === 'top' ? 'bottom' : 'top']: -6 }} />
      </div>, document.body)}
    {mode === 'dialog' && createPortal(
      <dialog ref={dialog} aria-labelledby={id} onClose={() => setMode('closed')}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        className="m-auto max-h-[85dvh] w-[min(26rem,92vw)] rounded-xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/45">
        <div className="p-5 text-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id={id} className="text-lg font-semibold">{title}</h2>
            <button type="button" aria-label="Close help" className="grid size-10 shrink-0 place-items-center rounded-md hover:bg-muted"
              onClick={() => dialog.current?.close()}><X className="size-5" /></button>
          </div>
          {children}
        </div>
      </dialog>, document.body)}
  </>;
}
