import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { IconTile, type Tone } from './Card';

/** Empty state: icon + why it is empty + the one action that fills it. */
export function EmptyState({
  icon,
  tone = 'brand',
  title,
  body,
  action,
}: {
  icon: ReactNode;
  tone?: Tone;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <IconTile tone={tone} size="xl">
        {icon}
      </IconTile>
      <h2 className="text-lg font-semibold">{title}</h2>
      {body ? <p className="max-w-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-2 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}

/** Error state: what happened + what to do, and a retry button. */
export function ErrorState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-4 text-center">
      <IconTile tone="red" size="xl">
        <TriangleAlert className="size-7" />
      </IconTile>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-sm text-muted">{body}</p>
      {action ? <div className="mt-2 w-full max-w-xs">{action}</div> : null}
    </div>
  );
}
