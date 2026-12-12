import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'

export default createMiddleware(routing)

// The API (/api), the health checks, Next.js' own files and files with an extension are not pages
export const config = { matcher: ['/((?!api|health|ready|_next|.*\\..*).*)'] }
