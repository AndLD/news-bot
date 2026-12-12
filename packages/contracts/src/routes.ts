import type { z } from 'zod'
import { healthSchema } from './health.js'

/** One route of the API: the API validates by its schemas and describes it in its OpenAPI document. */
export interface ApiRoute {
  readonly method: 'get' | 'post' | 'put' | 'patch' | 'delete'
  /** The path under the API's prefix. */
  readonly path: `/${string}`
  readonly operationId: string
  readonly summary: string
  readonly body?: z.ZodType
  readonly response: z.ZodType
}

export const API_ROUTES = {
  health: {
    method: 'get',
    path: '/health',
    operationId: 'getHealth',
    summary: 'The API answers',
    response: healthSchema
  },
  ready: {
    method: 'get',
    path: '/ready',
    operationId: 'getReadiness',
    summary: 'The API has started and reaches what it needs; 503 otherwise',
    response: healthSchema
  }
} as const satisfies Record<string, ApiRoute>
