import { useTranslations } from 'next-intl'
import type { JSX, ReactNode } from 'react'
import { SidebarShell } from '@/components/shell/sidebar-shell'

export default function CabinetLayout({ children }: { children: ReactNode }): JSX.Element {
  const t = useTranslations('Cabinet')
  return (
    <SidebarShell title={t('title')} items={[{ href: '/app', label: t('overview') }]}>
      {children}
    </SidebarShell>
  )
}
