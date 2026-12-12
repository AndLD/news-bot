import { useTranslations } from 'next-intl'
import type { JSX } from 'react'
import { Notice } from '@/components/shell/notice'

export default function CabinetPage(): JSX.Element {
  const t = useTranslations('Cabinet')
  return <Notice title={t('title')} text={t('empty')} />
}
