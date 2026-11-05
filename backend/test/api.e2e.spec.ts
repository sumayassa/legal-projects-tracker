/**
 * API tests against a real PostgreSQL database.
 * Set TEST_DATABASE_URL to an empty database you can wipe; the tests are skipped without it.
 */
import 'reflect-metadata';
import { execSync } from 'node:child_process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedReference } from '../prisma/seed';

const DB = process.env.TEST_DATABASE_URL;

describe.skipIf(!DB)('API', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const ids: Record<string, number> = {};

  const as = (who: 'admin' | 'assistant' | 'exec' | 'lead' | 'outsider') => {
    const email = `${who}@test.local`;
    const agent = request(app.getHttpServer());
    return {
      get: (url: string) => agent.get(url).set('x-dev-user', email),
      post: (url: string) => agent.post(url).set('x-dev-user', email),
      patch: (url: string) => agent.patch(url).set('x-dev-user', email),
      put: (url: string) => agent.put(url).set('x-dev-user', email),
    };
  };

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: DB, AUTH_MODE: 'dev', NODE_ENV: 'test', TODAY_OVERRIDE: '2026-11-05' });
    execSync('npx prisma migrate deploy', { env: process.env, stdio: 'ignore' });
    prisma = new PrismaClient();
    const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    await seedReference(prisma);

    const roles = { admin: 'ADMIN', assistant: 'ASSISTANT', exec: 'EXECUTIVE', lead: 'ASSISTANT', outsider: 'EXECUTIVE' } as const;
    for (const [who, role] of Object.entries(roles)) {
      const u = await prisma.user.create({ data: { email: `${who}@test.local`, displayName: who, role } });
      ids[who] = u.id;
    }
    ids.leadMember = (await prisma.teamMember.create({ data: { nameAr: 'المستشار القائد', userId: ids.lead } })).id;
    // 2026-11-06 (Thursday) is a test holiday; weekend is Saturday and Sunday.
    await prisma.holiday.create({ data: { date: new Date('2026-11-06T00:00:00Z'), nameAr: 'عطلة اختبار' } });

    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/setup');
    const { loadConfig } = await import('../src/config');
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configureApp(app, loadConfig());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it('health is public, other routes need a user', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
    await request(app.getHttpServer()).get('/api/projects').expect(401);
    await request(app.getHttpServer()).get('/api/projects').set('x-dev-user', 'nobody@test.local').expect(401);
  });

  it('serves the lookups from the workbook', async () => {
    const res = await as('exec').get('/api/lookups').expect(200);
    expect(res.body.types).toHaveLength(14);
    expect(res.body.statuses).toHaveLength(8);
    expect(res.body.entities).toHaveLength(75);
  });

  it('creates a project with a generated reference and round 1', async () => {
    const res = await as('assistant').post('/api/projects')
      .send({ title: 'قانون تجريبي', typeCode: 'LAWS', firstReceivedAt: '2026-10-01' })
      .expect(201);
    expect(res.body.ref).toBe('ق-2026-0001');
    expect(res.body.status.code).toBe('UNDER_STUDY');
    expect(res.body.rounds).toHaveLength(1);
    expect(res.body.responseTarget).toBe(20);
    // 1 Oct (Thu) → 5 Nov (Thu): 25 working days, so 5 over the 20-day target.
    expect(res.body.currentRound.sla).toMatchObject({ open: true, workingDays: 25, state: 'OVER', overBy: 5 });

    const second = await as('assistant').post('/api/projects').send({ title: 'قانون ثانٍ', typeCode: 'LAWS' }).expect(201);
    expect(second.body.ref).toBe('ق-2026-0002');
  });

  it('executives can read but not edit', async () => {
    await as('exec').get('/api/projects/ق-2026-0001').expect(200);
    await as('exec').post('/api/projects').send({ title: 'x', typeCode: 'LAWS' }).expect(403);
    await as('exec').patch('/api/projects/ق-2026-0001').send({ title: 'y' }).expect(403);
  });

  it('rejects bad input in Arabic', async () => {
    const res = await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', firstReceivedAt: '01/10/2026' }).expect(400);
    expect(JSON.stringify(res.body)).toContain('YYYY-MM-DD');
    await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', nature: 'NON_LEGISLATIVE' }).expect(400);
    await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', hacker: true }).expect(400);
  });

  it('applies the 5-day target to non-legislative decrees and skips holidays', async () => {
    const res = await as('assistant').post('/api/projects')
      .send({ title: 'مرسوم إداري', typeCode: 'EMIRI_DECREES', nature: 'NON_LEGISLATIVE', firstReceivedAt: '2026-11-03' })
      .expect(201);
    expect(res.body.ref).toBe('م-2026-0001');
    expect(res.body.responseTarget).toBe(5);
    // Reply on Mon 10 Nov: Wed 4, Thu 5, (Fri 6 holiday), (weekend), Mon 9, Tue 10 → 4 working days.
    const replied = await as('assistant').patch(`/api/projects/${encodeURIComponent(res.body.ref)}/rounds/1`).send({ repliedAt: '2026-11-10' }).expect(200);
    expect(replied.body.rounds[0].sla).toMatchObject({ open: false, workingDays: 4, state: 'WITHIN' });
  });

  it('opens rounds only after the previous one is replied, and logs events', async () => {
    const ref = encodeURIComponent('ق-2026-0001');
    await as('assistant').post(`/api/projects/${ref}/rounds`).send({ receivedAt: '2026-11-02' }).expect(409);
    await as('assistant').patch(`/api/projects/${ref}/rounds/1`).send({ repliedAt: '2026-09-30' }).expect(400);
    await as('assistant').patch(`/api/projects/${ref}/rounds/1`).send({ repliedAt: '2026-10-20' }).expect(200);
    await as('assistant').patch(`/api/projects/${ref}`).send({ statusCode: 'WITH_ENTITY' }).expect(200);
    await as('assistant').post(`/api/projects/${ref}/actions`).send({ text: 'أُرسلت الملاحظات إلى الجهة' }).expect(201);
    const res = await as('assistant').post(`/api/projects/${ref}/rounds`).send({ receivedAt: '2026-11-02' }).expect(201);
    expect(res.body.rounds).toHaveLength(2);
    expect(res.body.status.holder).toBe('ENTITY');
    expect(res.body.lastAction).toBe('أُرسلت الملاحظات إلى الجهة');
    expect(res.body.events.map((e: { kind: string }) => e.kind)).toEqual(
      expect.arrayContaining(['CREATED', 'ROUND_REPLIED', 'STATUS_CHANGED', 'ACTION', 'ROUND_OPENED']),
    );
  });

  describe('confidential projects', () => {
    let ref: string;

    it('are hidden from everyone outside the access list, including admins', async () => {
      const res = await as('assistant').post('/api/projects')
        .send({ title: 'مشروع سري', typeCode: 'POLICIES', confidential: true, leadMemberId: ids.leadMember, accessUserIds: [ids.exec] })
        .expect(201);
      ref = encodeURIComponent(res.body.ref);
      expect(res.body.access.map((a: { userId: number }) => a.userId).sort()).toEqual([ids.assistant, ids.exec].sort());

      await as('exec').get(`/api/projects/${ref}`).expect(200);
      await as('lead').get(`/api/projects/${ref}`).expect(200);
      await as('outsider').get(`/api/projects/${ref}`).expect(404);
      await as('admin').get(`/api/projects/${ref}`).expect(404);
      await as('admin').patch(`/api/projects/${ref}`).send({ title: 'x' }).expect(404);

      const list = await as('outsider').get('/api/projects').expect(200);
      expect(list.body.items.some((p: { confidential: boolean }) => p.confidential)).toBe(false);
    });

    it('are left out of dashboard totals for users who cannot see them', async () => {
      const outsider = await as('outsider').get('/api/dashboard/summary').expect(200);
      const exec = await as('exec').get('/api/dashboard/summary').expect(200);
      expect(exec.body.totals.all).toBe(outsider.body.totals.all + 1);
      expect(outsider.body.totals.confidentialVisible).toBe(0);
    });

    it('only the lead or an admin who can see it manages access', async () => {
      await as('assistant').put(`/api/projects/${ref}/access`).send({ userIds: [ids.outsider] }).expect(403);
      const res = await as('lead').put(`/api/projects/${ref}/access`).send({ userIds: [ids.outsider, ids.admin] }).expect(200);
      expect(res.body.access.map((a: { userId: number }) => a.userId).sort()).toEqual([ids.outsider, ids.admin, ids.lead].sort());
      await as('outsider').get(`/api/projects/${ref}`).expect(200);
      await as('exec').get(`/api/projects/${ref}`).expect(404);
      expect(res.body.events[0].kind).toBe('ACCESS_CHANGED');
    });
  });

  it('lets only admins manage holidays and targets', async () => {
    await as('assistant').put('/api/admin/holidays').send({ date: '2026-12-02', nameAr: 'عيد الاتحاد' }).expect(403);
    await as('admin').put('/api/admin/holidays').send({ date: '2026-12-02', nameAr: 'عيد الاتحاد' }).expect(200);
    const list = await as('exec').get('/api/admin/holidays').expect(200);
    expect(list.body.map((h: { date: string }) => h.date)).toContain('2026-12-02');
    await as('admin').put('/api/admin/sla-rules').send({ typeCode: 'LAWS', nature: 'NON_LEGISLATIVE', workingDays: 5 }).expect(400);
    const rule = await as('admin').put('/api/admin/sla-rules').send({ typeCode: 'LAWS', workingDays: 20 }).expect(200);
    expect(rule.body.workingDays).toBe(20);
  });

  it('records every change in the audit log', async () => {
    const count = await prisma.auditLog.count();
    expect(count).toBeGreaterThan(5);
  });
});
