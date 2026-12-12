import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common'
import { API_ERROR_CODE, type ApiError } from '@news-bot/contracts'
import { ZodError } from 'zod'

interface Reply {
  status(code: number): { json(body: ApiError): void }
}

/** Turns every error of the API into the one shape of the contract. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name)

  catch(exception: unknown, host: ArgumentsHost): void {
    const { status, body } = this.describe(exception)
    host.switchToHttp().getResponse<Reply>().status(status).json(body)
  }

  private describe(exception: unknown): { status: number; body: ApiError } {
    if (exception instanceof ZodError) {
      const issues = exception.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
      return {
        status: HttpStatus.BAD_REQUEST,
        body: { code: API_ERROR_CODE.ValidationFailed, message: 'The request is not valid', issues }
      }
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const code = status === (HttpStatus.NOT_FOUND as number) ? API_ERROR_CODE.NotFound : API_ERROR_CODE.RequestRefused
      return { status, body: { code, message: exception.message } }
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception))
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: API_ERROR_CODE.Internal, message: 'The request failed' }
    }
  }
}
