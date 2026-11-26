import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { ChatTurnDto } from './chat.dto';

/** Conversations are deleted this many days after their last message. */
export const CHAT_RETENTION_DAYS = 30;
const clean = (s: string | undefined | null, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Saved chat assistant conversations («المحادثات»). Every conversation belongs to one user, and every read or change
 * is limited to the signed-in user's own conversations: another user's conversation is "not found", for admins too.
 */
@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  private purge() {
    return this.prisma.chatConversation.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - CHAT_RETENTION_DAYS * 86400e3) } } });
  }

  private async own(user: AuthUser, id: number) {
    const c = await this.prisma.chatConversation.findFirst({ where: { id, userId: user.id } });
    if (!c) throw new NotFoundException('المحادثة غير موجودة');
    return c;
  }

  async list(user: AuthUser) {
    await this.purge();
    const rows = await this.prisma.chatConversation.findMany({
      where: { userId: user.id }, orderBy: { updatedAt: 'desc' }, take: 100,
      include: { _count: { select: { messages: true } } },
    });
    return {
      retentionDays: CHAT_RETENTION_DAYS,
      items: rows.map((c) => ({ id: c.id, title: c.title, titleSource: c.titleSource, updatedAt: c.updatedAt, count: c._count.messages })),
    };
  }

  async get(user: AuthUser, id: number) {
    await this.purge();
    await this.own(user, id);
    const c = await this.prisma.chatConversation.findUniqueOrThrow({ where: { id }, include: { messages: { orderBy: { id: 'asc' } } } });
    return {
      id: c.id, title: c.title, titleSource: c.titleSource, updatedAt: c.updatedAt,
      messages: c.messages.map((m) => ({ q: m.question, a: m.answer, failed: m.failed, at: m.createdAt })),
    };
  }

  /** Saves a turn. A new conversation is named by the assistant's title, else by the question until a title comes. */
  async addTurn(user: AuthUser, dto: ChatTurnDto) {
    await this.purge();
    const title = clean(dto.title, 80) || null;
    const question = clean(dto.question, 500);
    let id: number;
    if (dto.conversationId) {
      const c = await this.own(user, dto.conversationId);
      id = c.id;
      if (title && c.titleSource === 'QUESTION') await this.prisma.chatConversation.update({ where: { id }, data: { title, titleSource: 'MODEL' } });
    } else {
      const c = await this.prisma.chatConversation.create({
        data: { userId: user.id, owner: user.email.toLowerCase(), title: title ?? question.slice(0, 60), titleSource: title ? 'MODEL' : 'QUESTION' },
      });
      id = c.id;
    }
    await this.prisma.$transaction([
      this.prisma.chatMessage.create({ data: { conversationId: id, question, answer: (dto.answer ?? '').slice(0, 8000), failed: dto.failed ?? false } }),
      this.prisma.chatConversation.update({ where: { id }, data: { updatedAt: new Date() } }),
    ]);
    return this.get(user, id);
  }

  /** A name set by hand is never changed automatically. */
  async rename(user: AuthUser, id: number, title: string) {
    await this.own(user, id);
    await this.prisma.chatConversation.update({ where: { id }, data: { title: clean(title, 80), titleSource: 'USER' } });
    return this.get(user, id);
  }

  async remove(user: AuthUser, id: number) {
    await this.own(user, id);
    await this.prisma.chatConversation.delete({ where: { id } });
  }
}
