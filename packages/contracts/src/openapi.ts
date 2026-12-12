import { z } from 'zod'
import { apiErrorSchema } from './api-error.js'
import { API_PREFIX } from './prefix.js'
import type { ApiRoute } from './routes.js'

export interface OpenApiDocument {
  readonly openapi: '3.1.0'
  readonly info: { readonly title: string; readonly version: string }
  readonly servers: readonly { readonly url: string }[]
  readonly paths: Record<string, Record<string, unknown>>
}

function jsonSchema(schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> {
  const document: Record<string, unknown> = { ...z.toJSONSchema(schema, { io }) }
  delete document['$schema']
  return document
}

const content = (schema: z.ZodType, io: 'input' | 'output'): Record<string, unknown> => ({
  'application/json': { schema: jsonSchema(schema, io) }
})

function operation(route: ApiRoute): Record<string, unknown> {
  return {
    operationId: route.operationId,
    summary: route.summary,
    ...(route.body && { requestBody: { required: true, content: content(route.body, 'input') } }),
    responses: {
      '200': { description: 'Success', content: content(route.response, 'output') },
      default: { description: 'Error', content: content(apiErrorSchema, 'output') }
    }
  }
}

/** The OpenAPI document of the API, made from the routes' schemas. */
export function buildOpenApiDocument(routes: readonly ApiRoute[]): OpenApiDocument {
  const paths: OpenApiDocument['paths'] = {}
  for (const route of routes) paths[route.path] = { ...paths[route.path], [route.method]: operation(route) }

  return {
    openapi: '3.1.0',
    info: { title: 'Quaerentor Flow API', version: '1' },
    servers: [{ url: `/${API_PREFIX}` }],
    paths
  }
}
