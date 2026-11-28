import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type Tone = 'neutral' | 'brand' | 'success' | 'caution' | 'sos';

export function Card({ children, className = '', as: Tag = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'details'; 'aria-label'?: string }) {
  return (
    <Tag className={`card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function CardHeader({ icon, title, action, id }: { icon: IconName; title: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="card-head">
      <span className="icon-tile">
        <Icon name={icon} />
      </span>
      <h2 id={id}>{title}</h2>
      {action && <div className="action">{action}</div>}
    </div>
  );
}

export const CardBody = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`card-body ${className}`}>{children}</div>;

export const CardDesc = ({ children }: { children: ReactNode }) => <p className="card-desc">{children}</p>;

export function Badge({ tone = 'neutral', icon, dot, children, wrap }: { tone?: Tone; icon?: IconName; dot?: boolean; children: ReactNode; wrap?: boolean }) {
  return (
    <span className={`badge ${wrap ? 'badge-wrap' : ''}`} data-tone={tone}>
      {dot && <span className="dot" aria-hidden />}
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export function Notice({ tone, icon, children }: { tone: Exclude<Tone, 'neutral' | 'sos'>; icon: IconName; children: ReactNode }) {
  return (
    <div className="notice" data-tone={tone} role="status">
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

export function EmptyState({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <div className="empty" role="status">
      <Icon name={icon} />
      <div>{children}</div>
    </div>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Shown while the socket has not delivered the first state. Mirrors the real layout, not a spinner. */
export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="card" role="status" aria-busy="true" aria-label="Loading">
      <div className="card-body stack">
        <div className="skeleton skeleton-title" />
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton skeleton-row" />
        ))}
      </div>
    </div>
  );
}

export const hhmm = (ts: number) => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : hhmm(ts);
}
