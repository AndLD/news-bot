import type { z } from 'zod'
import { botListSchema, botSchema, createBotSchema, deletedSchema, updateBotSchema } from './bots/bot.js'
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
  },
  listBots: {
    method: 'get',
    path: '/bots',
    operationId: 'listBots',
    summary: "The signed-in user's bots",
    response: botListSchema
  },
  createBot: {
    method: 'post',
    path: '/bots',
    operationId: 'createBot',
    summary: "Creates a bot of the signed-in user; its language and time zone default to the user's",
    body: createBotSchema,
    response: botSchema
  },
  getBot: {
    method: 'get',
    path: '/bots/{botId}',
    operationId: 'getBot',
    summary: 'A bot of the signed-in user with its configuration; 404 for a bot of another user',
    response: botSchema
  },
  updateBot: {
    method: 'put',
    path: '/bots/{botId}',
    operationId: 'updateBot',
    summary: 'Saves a new version of a bot over the version given; 409 when that version is not the latest',
    body: updateBotSchema,
    response: botSchema
  },
  deleteBot: {
    method: 'delete',
    path: '/bots/{botId}',
    operationId: 'deleteBot',
    summary: 'Deletes a bot of the signed-in user',
    response: deletedSchema
  }
} as const satisfies Record<string, ApiRoute>
