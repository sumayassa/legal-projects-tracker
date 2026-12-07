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
import { agentSignature } from '../src/agent/agent-signature.guard';

const DB = process.env.TEST_DATABASE_URL;
const SECRET = 'test-secret-0123456789';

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
      delete: (url: string) => agent.delete(url).set('x-dev-user', email),
    };
  };

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: DB, AUTH_MODE: 'dev', NODE_ENV: 'test', TODAY_OVERRIDE: '2026-11-05', AGENT_WEBHOOK_SECRET: SECRET, AGENT_AUTO_APPLY_CONFIDENCE: '0.85' });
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
    app = mod.createNestApplication({ rawBody: true });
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
      .send({ title: 'قانون تجريبي', typeCode: 'LAWS', nature: 'LEGISLATIVE', orgUnitCode: 'DEPT_LOCAL_LEGISLATION', firstReceivedAt: '2026-10-01' })
      .expect(201);
    expect(res.body.ref).toBe('ق-2026-0001');
    expect(res.body.status.code).toBe('UNDER_STUDY');
    expect(res.body.rounds).toHaveLength(1);
    expect(res.body.responseTarget).toBe(20);
    // 1 Oct (Thu) → 5 Nov (Thu): 25 working days, so 5 over the 20-day target.
    expect(res.body.currentRound.sla).toMatchObject({ open: true, workingDays: 25, state: 'OVER', overBy: 5 });

    const second = await as('assistant').post('/api/projects').send({ title: 'قانون ثانٍ', typeCode: 'LAWS' }).expect(201);
    expect(second.body.ref).toBe('ق-2026-0002');
    // No department yet: no target. Another department: no target until its targets are set.
    expect(second.body).toMatchObject({ responseTarget: null, responseTargetNote: 'NO_DEPARTMENT' });
    const federal = await as('assistant').post('/api/projects').send({ title: 'قانون اتحادي', typeCode: 'LAWS', orgUnitCode: 'DEPT_FEDERAL_LEGISLATION' }).expect(201);
    expect(federal.body).toMatchObject({ responseTarget: null, responseTargetNote: 'NO_KPI' });
  });

  it('executives can read but not edit', async () => {
    await as('exec').get('/api/projects/ق-2026-0001').expect(200);
    await as('exec').post('/api/projects').send({ title: 'x', typeCode: 'LAWS' }).expect(403);
    await as('exec').patch('/api/projects/ق-2026-0001').send({ title: 'y' }).expect(403);
  });

  it('rejects bad input in Arabic', async () => {
    const res = await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', firstReceivedAt: '01/10/2026' }).expect(400);
    expect(JSON.stringify(res.body)).toContain('YYYY-MM-DD');
    await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', nature: 'OTHER' }).expect(400);
    await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', hacker: true }).expect(400);
  });

  it('applies the 5-day target to opinion and document requests and skips holidays', async () => {
    const res = await as('assistant').post('/api/projects')
      .send({ title: 'طلب رأي في مرسوم', typeCode: 'EMIRI_DECREES', nature: 'NON_LEGISLATIVE', orgUnitCode: 'DEPT_LOCAL_LEGISLATION', firstReceivedAt: '2026-11-03' })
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

  it('corrects details read wrongly: type and first date, with the first round moved and the edit counted', async () => {
    const created = await as('assistant').post('/api/projects')
      .send({ title: 'لائحه المنشات', typeCode: 'LAWS', nature: 'LEGISLATIVE', firstReceivedAt: '2026-11-04' }).expect(201);
    const ref = encodeURIComponent(created.body.ref);
    await as('assistant').patch(`/api/projects/${ref}`).send({ typeCode: 'NOPE' }).expect(400);
    await as('assistant').patch(`/api/projects/${ref}`).send({ firstReceivedAt: '2099-01-01' }).expect(400);
    const fixed = await as('assistant').patch(`/api/projects/${ref}`)
      .send({ title: 'لائحة المنشآت الصحية', typeCode: 'REGULATIONS', nature: 'NON_LEGISLATIVE', firstReceivedAt: '2026-11-03' }).expect(200);
    expect(fixed.body.ref).toBe(created.body.ref);
    expect(fixed.body.type.code).toBe('REGULATIONS');
    expect(fixed.body.rounds[0].receivedAt.slice(0, 10)).toBe('2026-11-03');
    expect(fixed.body.events[0]).toMatchObject({ kind: 'FIELD_EDITED', data: { fields: ['title', 'nature', 'typeId', 'firstReceivedAt'] } });
    await as('assistant').patch(`/api/projects/${ref}/rounds/1`).send({ repliedAt: '2026-11-05' }).expect(200);
    await as('assistant').patch(`/api/projects/${ref}`).send({ firstReceivedAt: '2026-11-06' }).expect(400);
    const q = await as('assistant').get('/api/agent-quality').expect(200);
    expect(q.body.projectEdits.byField).toMatchObject({ typeId: 1, firstReceivedAt: 1 });
  });

  it('assigns projects to departments, records transfers and breaks the dashboard down by sector', async () => {
    const lookups = await as('exec').get('/api/lookups').expect(200);
    expect(lookups.body.orgUnits).toHaveLength(7);
    expect(lookups.body.orgUnits.find((u: { code: string }) => u.code === 'DEPT_LOCAL_LEGISLATION').parent).toBe('SECTOR_LEGISLATION');

    const created = await as('assistant').post('/api/projects')
      .send({ title: 'قانون اتحادي تجريبي', typeCode: 'LAWS', orgUnitCode: 'DEPT_LOCAL_LEGISLATION', firstReceivedAt: '2026-11-02' })
      .expect(201);
    expect(created.body.unit).toMatchObject({ department: { code: 'DEPT_LOCAL_LEGISLATION' }, sector: { nameAr: 'قطاع التشريعات' } });
    await as('assistant').post('/api/projects').send({ title: 'x', typeCode: 'LAWS', orgUnitCode: 'NOPE' }).expect(400);

    const ref = encodeURIComponent(created.body.ref);
    const moved = await as('assistant').patch(`/api/projects/${ref}`).send({ orgUnitCode: 'DEPT_FEDERAL_LEGISLATION' }).expect(200);
    expect(moved.body.unit.department.nameAr).toBe('إدارة التشريعات الاتحادية');
    expect(moved.body.events[0]).toMatchObject({ kind: 'TRANSFERRED', data: { from: 'DEPT_LOCAL_LEGISLATION', to: 'DEPT_FEDERAL_LEGISLATION' } });
    expect(moved.body.events[0].text).toContain('إدارة التشريعات المحلية');

    const bySector = await as('exec').get('/api/projects?unit=SECTOR_LEGISLATION').expect(200);
    // Earlier tests put two projects in local legislation (one now with the entity) and one in federal legislation.
    expect(bySector.body.items.map((p: { ref: string }) => p.ref)).toContain(created.body.ref);
    expect(bySector.body.total).toBe(4);
    const byOther = await as('exec').get('/api/projects?unit=SECTOR_ADVISORY').expect(200);
    expect(byOther.body.total).toBe(0);

    const dash = await as('exec').get('/api/dashboard/summary').expect(200);
    const leg = dash.body.byUnit.sectors.find((s: { code: string }) => s.code === 'SECTOR_LEGISLATION');
    expect(leg).toMatchObject({ open: 4, atOffice: 3 });
    expect(leg.departments.find((d: { code: string }) => d.code === 'DEPT_FEDERAL_LEGISLATION')).toMatchObject({ open: 2, atOffice: 2 });
    expect(dash.body.byUnit.unassigned.open).toBe(dash.body.byUnit.open - 4);
  });

  it('keeps shared mailboxes: add, refuse a duplicate or a team member address, switch off, never a team member', async () => {
    const mb = { address: 'Federal.Leg@ECOUNCIL.AE', role: 'DEPARTMENT_TEAM', orgUnitCode: 'DEPT_FEDERAL_LEGISLATION', names: ['Federal Legislations'] };
    await as('assistant').post('/api/admin/mailboxes').send(mb).expect(403);
    await as('admin').post('/api/admin/mailboxes').send({ ...mb, orgUnitCode: null }).expect(400);
    const added = await as('admin').post('/api/admin/mailboxes').send(mb).expect(201);
    expect(added.body).toMatchObject({ address: 'federal.leg@ecouncil.ae', role: 'DEPARTMENT_TEAM', orgUnitCode: 'DEPT_FEDERAL_LEGISLATION', active: true });
    await as('admin').post('/api/admin/mailboxes').send(mb).expect(400);
    await as('admin').post('/api/admin/team-members').send({ nameAr: 'صندوق', email: 'federal.leg@ecouncil.ae' }).expect(400);
    const off = await as('admin').put(`/api/admin/mailboxes/${added.body.id}`).send({ ...mb, role: 'DG_OFFICE', active: false }).expect(200);
    expect(off.body).toMatchObject({ role: 'DG_OFFICE', orgUnitCode: null, active: false });
    const list = await as('exec').get('/api/admin/mailboxes').expect(200);
    expect(list.body.find((m: { id: number }) => m.id === added.body.id).active).toBe(false);
  });

  it('takes testers\' feedback with the page and a screenshot; the team sets its status and reply', async () => {
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
    const fb = { kind: 'PROBLEM', priority: 'HIGH', page: 'قائمة المشاريع · تصفية: بحث: الجمارك', url: '?view=projects&q=الجمارك', checkNo: 6, comment: 'التصفية لا تعمل', screenshot: `data:image/png;base64,${png}` };
    await as('exec').post('/api/feedback').send({ ...fb, kind: 'BUG' }).expect(400);
    await as('exec').post('/api/feedback').send({ ...fb, comment: 'x' }).expect(400);
    await as('exec').post('/api/feedback').send({ ...fb, screenshot: 'data:text/html;base64,PGI+' }).expect(400);
    const big = await as('exec').post('/api/feedback').send({ ...fb, screenshot: `data:image/jpeg;base64,${'A'.repeat(1_000_000)}` }).expect(201);
    expect(big.body.hasScreenshot).toBe(true);
    const sent = await as('exec').post('/api/feedback').send(fb).expect(201);
    expect(sent.body).toMatchObject({ kind: 'PROBLEM', priority: 'HIGH', status: 'NEW', checkNo: 6, hasScreenshot: true });
    const shot = await as('exec').get(`/api/feedback/${sent.body.id}/screenshot`).expect(200);
    expect(shot.headers['content-type']).toBe('image/png');
    expect(shot.body.length).toBe(70);
    await as('exec').patch(`/api/feedback/${sent.body.id}`).send({ status: 'DONE' }).expect(403);
    await as('assistant').patch(`/api/feedback/${sent.body.id}`).send({ status: 'MAYBE' }).expect(400);
    const done = await as('assistant').patch(`/api/feedback/${sent.body.id}`).send({ status: 'DONE', reply: 'أُصلح' }).expect(200);
    expect(done.body).toMatchObject({ status: 'DONE', reply: 'أُصلح' });
    const open = await as('exec').get('/api/feedback?status=open').expect(200);
    expect(open.body.some((f: { id: number }) => f.id === sent.body.id)).toBe(false);
    const mine = await as('exec').get('/api/feedback?mine=1').expect(200);
    expect(mine.body.find((f: { id: number }) => f.id === sent.body.id)).toMatchObject({ reply: 'أُصلح', screenshotUrl: `/api/feedback/${sent.body.id}/screenshot` });
  });

  it('imports external sectors with departments and breaks «مع القطاع» down by them', async () => {
    const tree = [{ nameAr: 'قطاع الشؤون التشغيلية', departments: ['إدارة جودة الحياة', ' إدارة   الخدمات المساندة '] }];
    await as('assistant').put('/api/admin/sectors').send(tree).expect(403);
    await as('admin').put('/api/admin/sectors').send([{ departments: ['x'] }]).expect(400);
    const put = await as('admin').put('/api/admin/sectors').send(tree).expect(200);
    const top = put.body.find((s: { nameAr: string }) => s.nameAr === 'قطاع الشؤون التشغيلية');
    const dept = put.body.find((s: { nameAr: string }) => s.nameAr === 'إدارة جودة الحياة');
    expect(top).toMatchObject({ level: 'SECTOR', parentId: null });
    expect(dept).toMatchObject({ level: 'DEPARTMENT', parentId: top.id });
    expect(put.body.some((s: { nameAr: string }) => s.nameAr === 'إدارة الخدمات المساندة')).toBe(true);
    await as('admin').put('/api/admin/sectors').send(tree).expect(200); // running it again changes nothing

    const lookups = await as('exec').get('/api/lookups').expect(200);
    expect(lookups.body.sectors.find((s: { id: number }) => s.id === dept.id)).toMatchObject({ level: 'DEPARTMENT', parentId: top.id });

    const base = { typeCode: 'LAWS', statusCode: 'WITH_SECTOR', firstReceivedAt: '2026-11-02' };
    const inDept = await as('assistant').post('/api/projects').send({ ...base, title: 'لدى إدارة', sectorId: dept.id }).expect(201);
    expect(inDept.body.sector).toMatchObject({ level: 'DEPARTMENT', top: { id: top.id }, department: { id: dept.id } });
    await as('assistant').post('/api/projects').send({ ...base, title: 'لدى القطاع', sectorId: top.id }).expect(201);
    await as('assistant').post('/api/projects').send({ ...base, title: 'قطاع غير محدد' }).expect(201);

    const dash = await as('exec').get('/api/dashboard/summary').expect(200);
    const ext = dash.body.byExternalSector;
    expect(ext.count).toBe(dash.body.byHolder.find((h: { holder: string }) => h.holder === 'SECTOR')?.count ?? ext.count);
    const s = ext.sectors.find((x: { id: number }) => x.id === top.id);
    expect(s).toMatchObject({ count: 2, noDepartment: 1, departments: [{ id: dept.id, nameAr: 'إدارة جودة الحياة', count: 1 }] });
    expect(ext.unspecified).toBeGreaterThanOrEqual(1);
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
    await as('admin').put('/api/admin/sla-rules').send({ orgUnitCode: 'NOPE', nature: 'NON_LEGISLATIVE', workingDays: 5 }).expect(400);
    await as('assistant').put('/api/admin/sla-rules').send({ orgUnitCode: 'DEPT_FEDERAL_LEGISLATION', nature: 'LEGISLATIVE', workingDays: 20 }).expect(403);
    const rule = await as('admin').put('/api/admin/sla-rules').send({ orgUnitCode: 'DEPT_FEDERAL_LEGISLATION', nature: 'LEGISLATIVE', workingDays: 20 }).expect(200);
    expect(rule.body.workingDays).toBe(20);
    const lookups = await as('exec').get('/api/lookups').expect(200);
    expect(lookups.body.slaRules).toEqual(expect.arrayContaining([
      expect.objectContaining({ orgUnitCode: 'DEPT_LOCAL_LEGISLATION', nature: 'NON_LEGISLATIVE', workingDays: 5 }),
      expect.objectContaining({ orgUnitCode: 'DEPT_FEDERAL_LEGISLATION', nature: 'LEGISLATIVE', workingDays: 20 }),
    ]));
  });

  it('keeps each user\'s chat conversations to that user only, named automatically, for 30 days', async () => {
    const mine = await as('exec').post('/api/chat/turns').send({ question: 'ما المشاريع المتأخرة؟', answer: 'لا يوجد.', title: 'المشاريع المتأخرة' }).expect(201);
    expect(mine.body).toMatchObject({ title: 'المشاريع المتأخرة', titleSource: 'MODEL', messages: [{ q: 'ما المشاريع المتأخرة؟', a: 'لا يوجد.', failed: false }] });
    const id = mine.body.id;
    // Named after the question until the assistant gives a title; a name set by hand is kept.
    const theirs = await as('assistant').post('/api/chat/turns').send({ question: 'سؤال المساعد', answer: '', failed: true }).expect(201);
    expect(theirs.body).toMatchObject({ title: 'سؤال المساعد', titleSource: 'QUESTION' });
    const named = await as('assistant').post('/api/chat/turns').send({ conversationId: theirs.body.id, question: 'مرة أخرى', answer: 'نعم', title: 'موضوع المساعد' }).expect(201);
    expect(named.body.title).toBe('موضوع المساعد');
    await as('exec').patch(`/api/chat/conversations/${id}`).send({ title: 'اسمي' }).expect(200);
    const again = await as('exec').post('/api/chat/turns').send({ conversationId: id, question: 'والجهات؟', answer: '3', title: 'آخر' }).expect(201);
    expect(again.body).toMatchObject({ title: 'اسمي', titleSource: 'USER' });
    expect(again.body.messages).toHaveLength(2);

    // Nobody else sees, continues, renames or deletes it, admins included.
    expect((await as('exec').get('/api/chat/conversations').expect(200)).body.items.map((c: { id: number }) => c.id)).toEqual([id]);
    expect((await as('admin').get('/api/chat/conversations').expect(200)).body.items).toEqual([]);
    await as('admin').get(`/api/chat/conversations/${id}`).expect(404);
    await as('assistant').post('/api/chat/turns').send({ conversationId: id, question: 'x', answer: 'y' }).expect(404);
    await as('assistant').patch(`/api/chat/conversations/${id}`).send({ title: 'z' }).expect(404);
    await as('assistant').delete(`/api/chat/conversations/${id}`).expect(404);
    expect((await as('exec').get(`/api/chat/conversations/${id}`).expect(200)).body.title).toBe('اسمي');

    // Deleted 30 days after the last message; deleting by hand works for the owner.
    await prisma.chatConversation.update({ where: { id }, data: { updatedAt: new Date(Date.now() - 31 * 86400e3) } });
    expect((await as('exec').get('/api/chat/conversations').expect(200)).body).toEqual({ retentionDays: 30, items: [] });
    await as('assistant').delete(`/api/chat/conversations/${theirs.body.id}`).expect(204);
    await as('assistant').get(`/api/chat/conversations/${theirs.body.id}`).expect(404);
  });

  it('rates chat answers (own conversations only), keeps suggested follow-ups, and replaces a retried failed answer', async () => {
    const fail = await as('exec').post('/api/chat/turns').send({ question: 'كم مشروعاً؟', answer: '', failed: true }).expect(201);
    const conv = fail.body.id;
    const failedId = fail.body.messages[0].id;
    await as('exec').patch(`/api/chat/conversations/${conv}/messages/${failedId}`).send({ rating: 1 }).expect(400);
    const retried = await as('exec').post('/api/chat/turns')
      .send({ conversationId: conv, retryOf: failedId, question: 'كم مشروعاً؟', answer: '4', suggestions: ['ما المتأخر منها؟', 'x', 'من يعمل عليها؟'] }).expect(201);
    expect(retried.body.messages).toHaveLength(1);
    const msg = retried.body.messages[0];
    expect(msg).toMatchObject({ a: '4', failed: false, rating: null, suggestions: ['ما المتأخر منها؟', 'من يعمل عليها؟'] });
    await as('assistant').patch(`/api/chat/conversations/${conv}/messages/${msg.id}`).send({ rating: -1 }).expect(404);
    await as('exec').patch(`/api/chat/conversations/${conv}/messages/${msg.id}`).send({ rating: 2 }).expect(400);
    const rated = await as('exec').patch(`/api/chat/conversations/${conv}/messages/${msg.id}`).send({ rating: 1 }).expect(200);
    expect(rated.body.messages[0].rating).toBe(1);
    const q = await as('assistant').get('/api/agent-quality').expect(200);
    expect(q.body.chat).toMatchObject({ helpful: 1, notHelpful: 0, helpfulRate: 100 });
    await as('exec').patch(`/api/chat/conversations/${conv}/messages/${msg.id}`).send({ rating: 0 }).expect(200);
    expect((await as('exec').get(`/api/chat/conversations/${conv}`).expect(200)).body.messages[0].rating).toBeNull();
  });

  it('keeps each user\'s dashboard language (Arabic by default, English on request)', async () => {
    expect((await as('exec').get('/api/me/preferences').expect(200)).body).toEqual({ language: 'ar' });
    await as('exec').put('/api/me/preferences').send({ language: 'fr' }).expect(400);
    expect((await as('exec').put('/api/me/preferences').send({ language: 'en' }).expect(200)).body).toEqual({ language: 'en' });
    expect((await as('exec').get('/api/me/preferences').expect(200)).body).toEqual({ language: 'en' });
    expect((await as('admin').get('/api/me/preferences').expect(200)).body).toEqual({ language: 'ar' });
    await as('exec').put('/api/me/preferences').send({ language: 'ar' }).expect(200);
  });

  it('records every change in the audit log', async () => {
    const count = await prisma.auditLog.count();
    expect(count).toBeGreaterThan(5);
  });
  describe('mailbox agent (n8n)', () => {
    const signed = (method: 'get' | 'post', url: string, body?: object, opts: { secret?: string; ts?: number } = {}) => {
      const raw = body ? JSON.stringify(body) : '';
      const ts = String(opts.ts ?? Math.floor(Date.now() / 1000));
      const req = request(app.getHttpServer())[method](url)
        .set('x-agent-timestamp', ts)
        .set('x-agent-signature', agentSignature(opts.secret ?? SECRET, ts, raw));
      return body ? req.set('content-type', 'application/json').send(raw) : req;
    };
    const email = (id: string, subject = 'مشروع قانون') => ({ messageId: id, from: 'entity@gov.ae', subject, receivedAt: '2026-11-04T06:00:00Z', bodyText: 'نص' });
    const extraction = (over: Record<string, unknown> = {}) => ({
      intent: 'new_project', confidence: 0.95, matchRef: null,
      project: { title: 'قانون حماية المستهلك', typeCode: 'LAWS', entityName: 'دائرة التنمية الاقتصادية', channelName: 'البريد الإلكتروني', nature: null },
      update: { statusCode: null, receivedAt: '2026-11-04', repliedAt: null, action: 'ورد مشروع القانون من الجهة للمراجعة' },
      confidentialHint: false, reason: 'مشروع جديد', ...over,
    });

    it('refuses unsigned, wrongly signed and stale calls', async () => {
      await request(app.getHttpServer()).get('/api/agent/context').expect(401);
      await signed('get', '/api/agent/context', undefined, { secret: 'wrong' }).expect(401);
      await signed('get', '/api/agent/context', undefined, { ts: Math.floor(Date.now() / 1000) - 3600 }).expect(401);
      // A signed-in user cannot call the agent routes either.
      await as('admin').get('/api/agent/context').expect(401);
    });

    it('serves the prompt, schema and lists', async () => {
      const res = await signed('get', '/api/agent/context').expect(200);
      expect(res.body.systemPrompt).toContain('دائرة التنمية الاقتصادية');
      expect(res.body.systemPrompt).toContain('مشروع سري'); // confidential titles are matchable by the agent
      expect(res.body.responseFormat.json_schema.schema.required).toContain('intent');
    });

    it('creates a project from a confident extraction, once per message', async () => {
      const res = await signed('post', '/api/agent/email-updates', { email: email('m1'), extraction: extraction(), model: 'deepseek' }).expect(200);
      expect(res.body).toMatchObject({ status: 'APPLIED', duplicate: false });
      const ref = res.body.projectRef;
      expect(ref).toMatch(/^ق-2026-\d{4}$/);
      const p = await as('exec').get(`/api/projects/${encodeURIComponent(ref)}`).expect(200);
      expect(p.body.entity.nameAr).toBe('دائرة التنمية الاقتصادية');
      expect(p.body.channel.nameAr).toBe('البريد الإلكتروني');
      expect(p.body.rounds[0].receivedAt).toBe('2026-11-04');
      expect(p.body.lastAction).toBe('ورد مشروع القانون من الجهة للمراجعة');
      expect(p.body.events.every((e: { source: string }) => e.source === 'AGENT')).toBe(true);

      const again = await signed('post', '/api/agent/email-updates', { email: email('m1'), extraction: extraction() }).expect(200);
      expect(again.body).toMatchObject({ duplicate: true, projectRef: ref });
    });

    it('updates a matched project: reply, status and action', async () => {
      const ref = 'ق-2026-0001';
      const res = await signed('post', '/api/agent/email-updates', {
        email: email('m2', 'ملاحظات المكتب'),
        extraction: extraction({ intent: 'update_project', matchRef: ref, update: { statusCode: 'WITH_ENTITY', receivedAt: null, repliedAt: null, action: 'أُرسلت ملاحظات المكتب إلى الجهة' } }),
      }).expect(200);
      expect(res.body.status).toBe('APPLIED');
      const p = await as('exec').get(`/api/projects/${encodeURIComponent(ref)}`).expect(200);
      expect(p.body.status.code).toBe('WITH_ENTITY');
      expect(p.body.lastAction).toBe('أُرسلت ملاحظات المكتب إلى الجهة');
    });

    it('sets «منجز» from an email only when the workflow verified it (office → outside, final outcome)', async () => {
      const ref = 'ق-2026-0001';
      const done = (id: string, completion?: unknown) => signed('post', '/api/agent/email-updates', {
        email: email(id, 'الرأي النهائي'),
        extraction: { ...extraction({ intent: 'update_project', matchRef: ref, update: { statusCode: 'FINISHED', receivedAt: null, repliedAt: null, action: 'أُرسل الرأي النهائي' } }), completion },
      }).expect(200);
      const held = await done('m-done-1');
      expect(held.body.status).toBe('PENDING_REVIEW');
      expect(held.body.reason).toContain('يحتاج تأكيداً');
      const clarification = await done('m-done-2', { found: false, verified: false, outgoingNotFinal: { n: 2 } });
      expect(clarification.body.status).toBe('PENDING_REVIEW');
      const ok = await done('m-done-3', { found: true, verified: true, from: 'Legal Operations', to: 'legal@dof.gov.ae' });
      expect(ok.body.status).toBe('APPLIED');
      expect((await as('exec').get(`/api/projects/${encodeURIComponent(ref)}`).expect(200)).body.status.code).toBe('FINISHED');
      await signed('post', '/api/agent/email-updates', {
        email: email('m-done-4', 'إعادة'), extraction: extraction({ intent: 'update_project', matchRef: ref, update: { statusCode: 'WITH_ENTITY', receivedAt: null, repliedAt: null, action: 'أُعيد' } }),
      }).expect(200);
    });

    it('queues low-confidence, unknown-entity, confidential and unreadable emails for review', async () => {
      const low = await signed('post', '/api/agent/email-updates', { email: email('m3'), extraction: extraction({ confidence: 0.4 }) }).expect(200);
      expect(low.body.status).toBe('PENDING_REVIEW');
      const unknown = await signed('post', '/api/agent/email-updates', {
        email: email('m4'), extraction: extraction({ project: { ...extraction().project, entityName: 'جهة غير موجودة' } }),
      }).expect(200);
      expect(unknown.body.status).toBe('PENDING_REVIEW');
      expect(unknown.body.reason).toContain('جهة غير موجودة');
      const conf = await signed('post', '/api/agent/email-updates', { email: email('m5'), extraction: extraction({ confidentialHint: true }) }).expect(200);
      expect(conf.body.status).toBe('PENDING_REVIEW');
      const bad = await signed('post', '/api/agent/email-updates', { email: email('m6'), error: 'invalid JSON' }).expect(200);
      expect(bad.body.status).toBe('FAILED');
      const spam = await signed('post', '/api/agent/email-updates', { email: email('m7'), extraction: extraction({ intent: 'not_relevant' }) }).expect(200);
      expect(spam.body.status).toBe('IGNORED');
    });

    it('hides queued emails about confidential projects from people who cannot see them', async () => {
      const secretRef = (await prisma.project.findFirstOrThrow({ where: { confidential: true } })).ref;
      await signed('post', '/api/agent/email-updates', {
        email: email('m8'), extraction: extraction({ intent: 'update_project', matchRef: secretRef, confidence: 0.5 }),
      }).expect(200);
      const outsider = await prisma.user.update({ where: { id: ids.outsider }, data: { role: 'ASSISTANT' } });
      const seenByAssistant = await as('assistant').get('/api/review').expect(200);
      expect(seenByAssistant.body.some((r: { subject: string; id: number }) => r.subject && r.id)).toBe(true);
      const canSee = await as('outsider').get('/api/review').expect(200); // outsider is now on the access list
      const exec = await prisma.user.update({ where: { id: ids.exec }, data: { role: 'ASSISTANT' } });
      const cannot = await as('exec').get('/api/review').expect(200); // exec was removed from the list
      expect(canSee.body.length).toBe(cannot.body.length + 1);
      await prisma.user.update({ where: { id: outsider.id }, data: { role: 'EXECUTIVE' } });
      await prisma.user.update({ where: { id: exec.id }, data: { role: 'EXECUTIVE' } });
    });

    it('applies a corrected item from the review queue and tracks the edit', async () => {
      await as('exec').get('/api/review').expect(403);
      const queue = await as('assistant').get('/api/review').expect(200);
      const item = queue.body.find((r: { reason: string }) => r.reason?.includes('جهة غير موجودة'));
      const fixed = { ...item.extraction, project: { ...item.extraction.project, entityName: 'دائرة الصحة' } };
      const res = await as('assistant').post(`/api/review/${item.id}/apply`).send({ extraction: fixed }).expect(200);
      expect(res.body).toMatchObject({ status: 'APPLIED', edited: true });
      await as('assistant').post(`/api/review/${item.id}/apply`).send({}).expect(400);

      const low = queue.body.find((r: { confidence: number }) => r.confidence === 0.4);
      await as('assistant').post(`/api/review/${low.id}/dismiss`).expect(200);

      const q = await as('assistant').get('/api/agent-quality').expect(200);
      expect(q.body.total).toBe(12);
      expect(q.body.byStatus).toMatchObject({ APPLIED: 5, IGNORED: 1, DISMISSED: 1, FAILED: 1, PENDING_REVIEW: 4 });
      expect(q.body.correctionsByField.entityName).toBe(1);
      expect(q.body.editedRate).toBe(100);
    });

    it('tries an unreadable email again when it comes back, but nothing else', async () => {
      const first = await signed('post', '/api/agent/email-updates', { email: email('m6r'), error: 'Unexpected end of JSON input' }).expect(200);
      expect(first.body.status).toBe('FAILED');
      const retry = await signed('post', '/api/agent/email-updates', { email: email('m6r'), extraction: extraction({ intent: 'not_relevant' }) }).expect(200);
      expect(retry.body).toMatchObject({ duplicate: false, status: 'IGNORED' });
      const again = await signed('post', '/api/agent/email-updates', { email: email('m6r'), error: 'x' }).expect(200);
      expect(again.body).toMatchObject({ duplicate: true, status: 'IGNORED' });
      expect(await prisma.inboundEmail.count({ where: { messageId: 'm6r' } })).toBe(1);
    });

    it('keeps the per-field certainty the model sends, without empty or invalid entries', async () => {
      const x = { ...extraction({ intent: 'not_relevant' }), fieldConfidence: { intent: 0.9, matchRef: null, title: 1.5, typeCode: 'high', entityName: 0.4, other: 0.7 } };
      await signed('post', '/api/agent/email-updates', { email: email('m7fc'), extraction: x }).expect(200);
      const row = await prisma.inboundEmail.findUniqueOrThrow({ where: { messageId: 'm7fc' } });
      expect((row.extraction as { fieldConfidence: unknown }).fieldConfidence).toEqual({ intent: 0.9, entityName: 0.4 });
    });

    it('keeps the Outlook link and the attachment list, and refuses a link that is not https', async () => {
      const files = [{ name: 'مسودة القانون.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 48213 }];
      const webLink = 'https://outlook.office365.com/owa/?ItemID=AAk%3D&exvsurl=1&viewmodel=ReadMessageItem';
      await signed('post', '/api/agent/email-updates', { email: { ...email('m8at'), webLink, attachments: files }, extraction: extraction({ intent: 'not_relevant' }) }).expect(200);
      const row = await prisma.inboundEmail.findUniqueOrThrow({ where: { messageId: 'm8at' } });
      expect(row.webLink).toBe(webLink);
      expect(row.attachments).toEqual(files);
      await signed('post', '/api/agent/email-updates', { email: { ...email('m8bad'), webLink: 'javascript:alert(1)' }, extraction: extraction({ intent: 'not_relevant' }) }).expect(400);
    });

    it('puts team members from the email on the project, or else the department head', async () => {
      const unit = await prisma.orgUnit.findUniqueOrThrow({ where: { code: 'DEPT_LOCAL_LEGISLATION' } });
      const head = await prisma.teamMember.create({ data: { nameAr: 'رئيسة الإدارة التجريبية', orgUnitId: unit.id } });
      await prisma.orgUnit.update({ where: { id: unit.id }, data: { leadMemberId: head.id } });
      const cc = await prisma.teamMember.create({ data: { nameAr: 'عضو نسخة', email: 'cc.member@legal.test' } });
      const named = await prisma.teamMember.create({ data: { nameAr: 'فاطمة سعيد التجريبية' } });
      const newProject = (id: string, extra: Record<string, unknown>) => signed('post', '/api/agent/email-updates', {
        email: { ...email(id), ...extra },
        extraction: extraction({ project: { title: 'مشروع فريق ' + id, typeCode: 'LAWS', entityName: null, channelName: null, nature: null, departmentCode: 'DEPT_LOCAL_LEGISLATION' } }),
      }).expect(200);
      const a = await newProject('m9team', { recipients: [{ address: 'CC.Member@legal.test', kind: 'cc' }], bodyText: 'يرجى التنسيق مع فاطمه سعيد التجريبيّة.' });
      const b = await newProject('m9head', { bodyText: 'لا أحد' });
      const team = async (ref: string) => (await prisma.projectMember.findMany({ where: { project: { ref } } })).map((m) => [m.teamMemberId, m.isLead]).sort();
      expect(a.body.status).toBe('APPLIED');
      expect(await team(a.body.projectRef)).toEqual([[cc.id, false], [named.id, false]].sort());
      expect(await team(b.body.projectRef)).toEqual([[head.id, true]]);
    });

    it('reads who works on what: matches team members by short name, keeps their task, lists the others', async () => {
      const sara = await prisma.teamMember.create({ data: { nameAr: 'سارة محمد الكعبي' } });
      const res = await signed('post', '/api/agent/email-updates', {
        email: { ...email('m10who'), bodyText: 'يرجى من الأستاذة سارة الكعبي دراسة المشروع.' },
        extraction: {
          ...extraction({ project: { title: 'مشروع من يعمل', typeCode: 'LAWS', entityName: null, channelName: null, nature: 'LEGISLATIVE', departmentCode: 'DEPT_LOCAL_LEGISLATION' } }),
          assignees: [
            { name: 'الأستاذة سارة الكعبي', email: null, task: 'دراسة المشروع', lead: true, evidence: 'الرسالة 1: يرجى من الأستاذة سارة الكعبي دراسة المشروع' },
            { name: 'خالد المنصوري', email: null, task: 'مراجعة الصياغة', lead: false, evidence: 'الرسالة 1' },
          ],
        },
      }).expect(200);
      const p = await as('exec').get(`/api/projects/${encodeURIComponent(res.body.projectRef)}`).expect(200);
      expect(p.body.members).toEqual([expect.objectContaining({ id: sara.id, isLead: true, task: 'دراسة المشروع' })]);
      expect(p.body.workers).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'الأستاذة سارة الكعبي', memberId: sara.id, task: 'دراسة المشروع' }),
        expect.objectContaining({ name: 'خالد المنصوري', memberId: null, task: 'مراجعة الصياغة' }),
      ]));
      expect(p.body).toMatchObject({ responseTarget: 20, responseTargetNote: null });
    });
  });
});
