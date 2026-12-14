'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { cn } from '@/lib/utils';

export default function PersistentAccordionSection({ id, title, children, defaultOpen = true, className, triggerClassName, edit }: {
  id: string;
  title: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  triggerClassName?: string;
  edit?: { label: string; onClick: () => void };
}) {
  const key = `dxd-accordion:${id}`;
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    try { const stored = window.localStorage.getItem(key); if (stored != null) setOpen(stored === '1'); } catch {}
  }, [key]);
  const set = (next: boolean) => { setOpen(next); try { window.localStorage.setItem(key, next ? '1' : '0'); } catch {} };
  return <Accordion type="single" collapsible value={open ? 'section' : ''} onValueChange={(value) => set(value === 'section')} className={cn('rounded-lg border px-4', className)}>
    <AccordionItem value="section" className="border-0">
      <div className="group/heading flex items-center [&>h3]:min-w-0 [&>h3]:flex-1">
        {edit && (
          <button type="button" aria-label={edit.label} title={edit.label} onClick={edit.onClick}
            className="-ml-3 mr-1 grid size-11 shrink-0 place-items-center rounded-md text-foreground transition-opacity hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [@media(hover:hover)_and_(pointer:fine)]:opacity-35 group-hover/heading:!opacity-100 focus-visible:!opacity-100">
            <Pencil aria-hidden="true" className="size-4" />
          </button>
        )}
        <AccordionTrigger className={cn('py-3 hover:no-underline', triggerClassName)}>{title}</AccordionTrigger>
      </div>
      <AccordionContent forceMount inert={!open} style={open ? undefined : { height: 0 }}>
        {children}
      </AccordionContent>
    </AccordionItem>
  </Accordion>;
}
