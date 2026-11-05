import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import {
  ActionDto, CreateProjectDto, ListProjectsQuery, OpenRoundDto, ReplyRoundDto, SetAccessDto, UpdateProjectDto,
} from './projects.dto';
import { ProjectsService } from './projects.service';

/** Executives read; assistants and admins edit. */
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListProjectsQuery) {
    return this.projects.list(user, q);
  }

  @Get(':ref')
  get(@CurrentUser() user: AuthUser, @Param('ref') ref: string) {
    return this.projects.get(user, ref);
  }

  @Post()
  @Roles('ASSISTANT', 'ADMIN')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateProjectDto) {
    return this.projects.create({ user }, dto);
  }

  @Patch(':ref')
  @Roles('ASSISTANT', 'ADMIN')
  update(@CurrentUser() user: AuthUser, @Param('ref') ref: string, @Body() dto: UpdateProjectDto) {
    return this.projects.update({ user }, ref, dto);
  }

  @Post(':ref/rounds')
  @Roles('ASSISTANT', 'ADMIN')
  openRound(@CurrentUser() user: AuthUser, @Param('ref') ref: string, @Body() dto: OpenRoundDto) {
    return this.projects.openRound({ user }, ref, dto);
  }

  @Patch(':ref/rounds/:number')
  @Roles('ASSISTANT', 'ADMIN')
  reply(@CurrentUser() user: AuthUser, @Param('ref') ref: string, @Param('number', ParseIntPipe) n: number, @Body() dto: ReplyRoundDto) {
    return this.projects.replyRound({ user }, ref, n, dto);
  }

  @Post(':ref/actions')
  @Roles('ASSISTANT', 'ADMIN')
  action(@CurrentUser() user: AuthUser, @Param('ref') ref: string, @Body() dto: ActionDto) {
    return this.projects.addAction({ user }, ref, dto);
  }

  /** Lead or admin only (checked in the service), and only on projects they can see. */
  @Put(':ref/access')
  @Roles('ASSISTANT', 'ADMIN')
  access(@CurrentUser() user: AuthUser, @Param('ref') ref: string, @Body() dto: SetAccessDto) {
    return this.projects.setAccess({ user }, ref, dto);
  }
}
