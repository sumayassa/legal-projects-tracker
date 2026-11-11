import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../config';
import { PrismaService } from '../prisma/prisma.service';
import { IS_PUBLIC, ROLES } from './decorators';
import { EntraVerifier } from './entra';

/**
 * Signs the request in and checks its role.
 * - AUTH_MODE=entra (production): a Microsoft Entra ID bearer token; role from security groups.
 * - AUTH_MODE=dev (local only): the `x-dev-user` header names an existing user's email.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly verifier?: EntraVerifier;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    if (cfg.authMode === 'entra') this.verifier = new EntraVerifier(cfg.entra);
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<Request>();
    req.user = this.cfg.authMode === 'dev' ? await this.devUser(req) : await this.entraUser(req);

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (roles && !roles.includes(req.user.role)) throw new ForbiddenException('ليست لديك صلاحية لهذا الإجراء');
    return true;
  }

  private async devUser(req: Request) {
    const email = String(req.header('x-dev-user') ?? '').toLowerCase();
    const user = email ? await this.prisma.user.findUnique({ where: { email } }) : null;
    if (!user || !user.active) throw new UnauthorizedException('مستخدم غير معروف');
    return { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
  }

  private async entraUser(req: Request) {
    const header = req.header('authorization') ?? '';
    if (!header.startsWith('Bearer ')) throw new UnauthorizedException('يلزم تسجيل الدخول');
    let identity;
    try {
      identity = await this.verifier!.verify(header.slice(7));
    } catch {
      throw new UnauthorizedException('رمز الدخول غير صالح');
    }
    if (!identity.role) throw new ForbiddenException('حسابك غير مضاف إلى أي مجموعة صلاحيات');
    const user = await this.prisma.user.upsert({
      where: { email: identity.email },
      update: { entraOid: identity.oid, displayName: identity.name, role: identity.role },
      create: { email: identity.email, entraOid: identity.oid, displayName: identity.name, role: identity.role },
    });
    if (!user.active) throw new ForbiddenException('الحساب موقوف');
    return { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
  }
}
