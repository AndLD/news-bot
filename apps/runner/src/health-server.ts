import { createServer, type Server } from 'node:http'
import { API_ROUTES, HEALTH_STATUS } from '@news-bot/contracts'

/** The runner serves no API: only the health check that its container asks (record 0002). */
export function startHealthServer(port: number): Promise<Server> {
  const server = createServer((request, response) => {
    const found = request.url === API_ROUTES.health.path
    response.writeHead(found ? 200 : 404, { 'content-type': 'application/json' })
    response.end(found ? JSON.stringify({ status: HEALTH_STATUS.Ok }) : '')
  })
  return new Promise((resolve) => {
    server.listen(port, () => {
      resolve(server)
    })
  })
}
