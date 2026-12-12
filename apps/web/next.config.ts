import createNextIntlPlugin from 'next-intl/plugin'
import type { NextConfig } from 'next'

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts')

const config: NextConfig = {
  turbopack: { root: `${import.meta.dirname}/../..` }
}

export default withNextIntl(config)
