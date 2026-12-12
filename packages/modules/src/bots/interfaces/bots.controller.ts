import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Put,
  UseGuards
} from '@nestjs/common'
import {
  type Bot,
  type BotList,
  createBotSchema,
  type CreateBot,
  type UpdateBot,
  updateBotSchema
} from '@news-bot/contracts'
import type { Result } from '@news-bot/kernel'
import { CurrentUser, SignedIn, type User } from '../../accounts/index.js'
import { type Answer, ZodValidationPipe } from '../../nest/index.js'
import { BOTS, type Bots } from '../application/bots.js'
import { BOT_FAILURE, type BotFailure, type StoredBot } from '../application/stored-bot.js'

const answerOf = ({ id, name, state, version, configuration, createdAt, updatedAt }: StoredBot): Bot => ({
  id,
  name,
  state,
  version,
  configuration,
  createdAt: createdAt.toISOString(),
  updatedAt: updatedAt.toISOString()
})

/** The bot of a result, or the HTTP error of its failure. */
function botOf(result: Result<StoredBot, BotFailure>): Bot {
  if (result.ok) return answerOf(result.value)
  if (result.error === BOT_FAILURE.StaleVersion) {
    throw new ConflictException('The bot was saved meanwhile; read it again before saving')
  }
  throw new NotFoundException('No such bot')
}

/** The signed-in user's bots (the routes `listBots` to `deleteBot` of the contracts). */
@Controller('bots')
@UseGuards(SignedIn)
export class BotsController {
  constructor(@Inject(BOTS) private readonly bots: Bots) {}

  @Get()
  list(@CurrentUser() user: User): Answer<BotList> {
    return this.bots
      .list(user)
      .then((bots) => ({ bots: bots.map((bot) => ({ ...bot, updatedAt: bot.updatedAt.toISOString() })) }))
  }

  @Post()
  @HttpCode(200)
  create(@CurrentUser() user: User, @Body(new ZodValidationPipe(createBotSchema)) body: CreateBot): Answer<Bot> {
    return this.bots.create(user, body).then(answerOf)
  }

  @Get(':botId')
  read(@CurrentUser() user: User, @Param('botId') botId: string): Answer<Bot> {
    return this.bots.read(user, botId).then(botOf)
  }

  @Put(':botId')
  update(
    @CurrentUser() user: User,
    @Param('botId') botId: string,
    @Body(new ZodValidationPipe(updateBotSchema)) body: UpdateBot
  ): Answer<Bot> {
    return this.bots.update(user, botId, body).then(botOf)
  }

  @Delete(':botId')
  delete(@CurrentUser() user: User, @Param('botId') botId: string): Answer<{ deleted: true }> {
    return this.bots.delete(user, botId).then((result) => {
      if (!result.ok) throw new NotFoundException('No such bot')
      return { deleted: true as const }
    })
  }
}
