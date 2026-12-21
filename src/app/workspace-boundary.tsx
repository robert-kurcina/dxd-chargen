'use client';

import dynamic from 'next/dynamic';
import { useSelectedLayoutSegments } from 'next/navigation';

const Workspace = dynamic(() => import('./(workspace)/workspace-provider').then(module => module.ForgeWorkspace));

// Keep the same in-memory draft and undo stack when opening a character from Administration.
export default function WorkspaceBoundary({ children }: { children: React.ReactNode }) {
  const [area, tab] = useSelectedLayoutSegments();
  if (area === '(workspace)' || (area === 'admin' && tab === 'characters')) {
    return <Workspace>{children}</Workspace>;
  }
  return children;
}
