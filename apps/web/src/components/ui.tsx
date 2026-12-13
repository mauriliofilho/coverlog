import { cloneElement, type ReactElement, type ReactNode, useId } from 'react'
import { useApp } from '../state.tsx'

export function Spinner() {
  return (
    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
  )
}

export function Button({
  children,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' }) {
  const styles =
    variant === 'primary'
      ? 'bg-brand-600 hover:bg-brand-700 text-white'
      : variant === 'danger'
        ? 'bg-red-600 hover:bg-red-700 text-white'
        : 'bg-transparent hover:bg-slate-100 text-slate-700'
  return (
    <button
      {...props}
      className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${props.className ?? ''}`}
    >
      {children}
    </button>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useApp()
  const styles: Record<string, string> = {
    completed: 'bg-emerald-100 text-emerald-800',
    on_track: 'bg-emerald-100 text-emerald-800',
    due_soon: 'bg-amber-100 text-amber-800',
    in_progress: 'bg-blue-100 text-blue-800',
    scheduled: 'bg-slate-100 text-slate-700',
    overdue: 'bg-red-100 text-red-800',
    at_risk: 'bg-red-100 text-red-800',
    expired: 'bg-zinc-200 text-zinc-700',
    upcoming: 'bg-slate-100 text-slate-700',
    cancelled: 'bg-zinc-100 text-zinc-500',
    pending: 'bg-amber-100 text-amber-800',
    approved: 'bg-emerald-100 text-emerald-800',
    rejected: 'bg-zinc-200 text-zinc-600',
  }
  const label =
    t(status as never) !== status ? t(status as never) : t(`orderStatus.${status}` as never)
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${styles[status] ?? 'bg-slate-100 text-slate-700'}`}
    >
      {label}
    </span>
  )
}

export function Field({
  label,
  children,
}: {
  label: string
  children: ReactElement<{ id?: string }>
}) {
  const id = useId()
  return (
    <label htmlFor={id} className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-slate-600">{label}</span>
      {cloneElement(children, { id: children.props.id ?? id })}
    </label>
  )
}

export const inputClass =
  'rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-brand-600 focus:outline-none'

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">{children}</p>
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white ${className}`}>{children}</div>
  )
}
