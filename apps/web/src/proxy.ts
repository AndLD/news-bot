import createMiddleware from 'next-intl/middleware'
import { routing } from './i18n/routing'

export default createMiddleware(routing)

// The API (/api), Next.js' own files and files with an extension are not pages
export const config = { matcher: ['/((?!api|_next|.*\\..*).*)'] }
