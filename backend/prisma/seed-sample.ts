// Demo data for local development and the frontend. Never run it on production.
// The real system starts empty and is filled from the mailbox.
import { PrismaClient } from '@prisma/client';
import { seedReference } from './seed';

const SAMPLES = [
  { type: 'LAWS', title: 'قانون تنظيم الأنشطة الاقتصادية', status: 'WITH_ENTITY', entity: 'دائرة التنمية الاقتصادية', rounds: [['2026-03-02', '2026-03-26'], ['2026-06-01', '2026-06-24'], ['2026-09-14', '2026-10-08']] },
  { type: 'REGULATIONS', title: 'اللائحة التنفيذية لقانون المختبرات', status: 'UNDER_STUDY', entity: 'دائرة الصحة', rounds: [['2026-10-05', null]] },
  { type: 'EMIRI_DECREES', title: 'مرسوم إعادة تنظيم جهة حكومية', status: 'WITH_SECTOR', nature: 'NON_LEGISLATIVE', rounds: [['2026-10-20', '2026-10-23']] },
  { type: 'CIRCULARS', title: 'تعميم بشأن مواعيد الدوام الرسمي', status: 'ISSUED', rounds: [['2026-09-01', '2026-09-18']] },
  { type: 'POLICIES', title: 'سياسة حوكمة البيانات القانونية', status: 'STOPPED', confidential: true, rounds: [['2026-07-06', '2026-07-30']] },
] as const;

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to load demo data with NODE_ENV=production');
  const prisma = new PrismaClient();
  try {
    await seedReference(prisma);
    const admin = await prisma.user.upsert({
      where: { email: 'demo.admin@example.local' }, update: {},
      create: { email: 'demo.admin@example.local', displayName: 'مدير تجريبي', role: 'ADMIN' },
    });
    await prisma.user.upsert({ where: { email: 'demo.assistant@example.local' }, update: {}, create: { email: 'demo.assistant@example.local', displayName: 'مساعد تجريبي', role: 'ASSISTANT' } });
    await prisma.user.upsert({ where: { email: 'demo.exec@example.local' }, update: {}, create: { email: 'demo.exec@example.local', displayName: 'قيادي تجريبي', role: 'EXECUTIVE' } });
    const lead = await prisma.teamMember.upsert({ where: { nameAr: 'مستشار تجريبي' }, update: {}, create: { nameAr: 'مستشار تجريبي', userId: admin.id } });

    for (const s of SAMPLES) {
      const type = await prisma.projectType.findUniqueOrThrow({ where: { code: s.type } });
      const status = await prisma.status.findUniqueOrThrow({ where: { code: s.status } });
      const entity = 'entity' in s ? await prisma.entity.findUnique({ where: { nameAr: s.entity } }) : null;
      const year = Number(s.rounds[0][0].slice(0, 4));
      const counter = await prisma.refCounter.upsert({
        where: { prefix_year: { prefix: type.refPrefix, year } }, update: { last: { increment: 1 } }, create: { prefix: type.refPrefix, year, last: 1 },
      });
      const ref = `${type.refPrefix}-${year}-${String(counter.last).padStart(4, '0')}`;
      await prisma.project.create({
        data: {
          ref, title: s.title, typeId: type.id, statusId: status.id, entityId: entity?.id,
          nature: 'nature' in s ? s.nature : undefined,
          confidential: 'confidential' in s ? s.confidential : false,
          firstReceivedAt: new Date(`${s.rounds[0][0]}T00:00:00Z`),
          members: { create: [{ teamMemberId: lead.id, isLead: true }] },
          rounds: { create: s.rounds.map(([r, a], i) => ({ number: i + 1, receivedAt: new Date(`${r}T00:00:00Z`), repliedAt: a ? new Date(`${a}T00:00:00Z`) : null })) },
          events: { create: [{ kind: 'CREATED', text: `أُنشئ المشروع ${ref} (بيانات تجريبية)`, source: 'SYSTEM' }] },
        },
      });
      console.log(`  ${ref} ${s.title}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().then(() => console.log('Demo data loaded.'));
