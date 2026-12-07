import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators';
import { ChatRateDto, ChatRenameDto, ChatTurnDto } from './chat.dto';
import { ChatService } from './chat.service';

/** The signed-in user's own chat conversations («المحادثات»); nobody else's are ever listed or opened. */
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('conversations')
  list(@CurrentUser() user: AuthUser) {
    return this.chat.list(user);
  }

  @Get('conversations/:id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.chat.get(user, id);
  }

  @Post('turns')
  addTurn(@CurrentUser() user: AuthUser, @Body() dto: ChatTurnDto) {
    return this.chat.addTurn(user, dto);
  }

  @Patch('conversations/:id')
  rename(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: ChatRenameDto) {
    return this.chat.rename(user, id, dto.title);
  }

  /** 👍/👎 on one of the user's own answers. */
  @Patch('conversations/:id/messages/:messageId')
  rate(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number, @Param('messageId', ParseIntPipe) messageId: number, @Body() dto: ChatRateDto) {
    return this.chat.rate(user, id, messageId, dto.rating);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    await this.chat.remove(user, id);
  }
}
