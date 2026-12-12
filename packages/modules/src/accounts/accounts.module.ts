import { Module } from '@nestjs/common'
import type { Clock } from '@news-bot/kernel'
import type { Database } from '../database/index.js'
import { CLOCK, DATABASE } from '../nest/index.js'
import type { Authenticator } from './application/authenticator.js'
import { SIGN_IN, SignIn } from './application/sign-in.js'
import { PrismaUserRepository } from './infrastructure/prisma-user-repository.js'
import { SignedIn } from './interfaces/signed-in.guard.js'

/** The port of the sign-in that the API's composition root provides: the access tokens now, the identity provider from 12.1. */
export const AUTHENTICATOR = Symbol('Authenticator')

@Module({
  providers: [
    {
      provide: SIGN_IN,
      useFactory: (authenticator: Authenticator, database: Database, clock: Clock) =>
        new SignIn(authenticator, new PrismaUserRepository(database), clock),
      inject: [AUTHENTICATOR, DATABASE, CLOCK]
    },
    SignedIn
  ],
  exports: [SIGN_IN, SignedIn]
})
export class AccountsModule {}
