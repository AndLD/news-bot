import { z } from 'zod'

/** The codes of the API's errors; the pages translate them (record 0007). */
export const API_ERROR_CODE = {
  ValidationFailed: 'validation_failed',
  NotFound: 'not_found',
  /** Not signed in. */
  Unauthenticated: 'unauthenticated',
  /** A save over a version that is no longer the latest: another tab or device saved meanwhile. */
  VersionConflict: 'version_conflict',
  /** A token or a key that its service refused when it was checked. */
  SecretRefused: 'secret_refused',
  RequestRefused: 'request_refused',
  Internal: 'internal'
} as const

export type ApiErrorCode = (typeof API_ERROR_CODE)[keyof typeof API_ERROR_CODE]

/** The one shape of every error of the API. */
export const apiErrorSchema = z.object({
  code: z.enum(API_ERROR_CODE),
  message: z.string(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional()
})

export type ApiError = z.infer<typeof apiErrorSchema>
