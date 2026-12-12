import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { SidebarShell } from '@/components/shell/sidebar-shell'

export default function AdminLayout({ children }: { children: ReactNode }): JSX.Element {
  const t = useTranslations('Admin')
  return (
    <SidebarShell title={t('title')} items={[{ href: '/admin', label: t('overview') }]}>
      {children}
    </SidebarShell>
  )
}
