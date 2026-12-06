import type { HTMLAttributes, ReactNode } from 'react';

/** Colour = meaning. Design system v2 keeps tiles greyscale unless the colour means something:
 *  brand = solid ink, green = done, red = problem, orange = needs attention / the bus, blue = map / info.
 *  purple, gold and gray stay neutral grey. */
export type Tone = 'brand' | 'green' | 'red' | 'orange' | 'blue' | 'purple' | 'gold' | 'gray';

export function Card({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`surface p-4 md:p-6 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function IconTile({
  tone = 'brand',
  size = 'md',
  children,
}: {
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: ReactNode;
}) {
  return (
    <span aria-hidden className={`icon-tile ${size === 'md' ? '' : size}`} data-tone={tone}>
      {children}
    </span>
  );
}

export function CardHeader({
  icon,
  tone = 'brand',
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  tone?: Tone;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <IconTile tone={tone}>{icon}</IconTile>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-snug font-semibold">{title}</h2>
        {hint ? <p className="mt-0.5 text-sm text-muted">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}
