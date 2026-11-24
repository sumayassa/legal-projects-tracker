// Loads reference data. Safe to run repeatedly.
import { PrismaClient } from '@prisma/client';
import lists from './data/workbook-lists.json';
import classificationRules from './data/classification-rules.json';
import {
  LEGISLATION_TARGET_DAYS, LEGISLATION_TYPES, MAILBOX_ROLES, NON_LEGISLATIVE_TARGET_DAYS, ORG_UNITS, PROJECT_TYPES, STATUS_HOLDERS,
} from './reference-data';
import { AGENT_EMAIL } from '../src/common/constants';

export async function seedReference(prisma: PrismaClient) {
  for (const [i, t] of PROJECT_TYPES.entries()) {
    await prisma.projectType.upsert({ where: { code: t.code }, update: { ...t, sortOrder: i + 1 }, create: { ...t, sortOrder: i + 1 } });
  }
  for (const [i, nameAr] of lists.statuses.entries()) {
    const s = STATUS_HOLDERS[nameAr];
    if (!s) throw new Error(`Unknown status in workbook list: ${nameAr}`);
    await prisma.status.upsert({ where: { code: s.code }, update: { nameAr, holder: s.holder, sortOrder: i + 1 }, create: { code: s.code, nameAr, holder: s.holder, sortOrder: i + 1 } });
  }
  for (const nameAr of lists.channels) await prisma.channel.upsert({ where: { nameAr }, update: {}, create: { nameAr } });
  for (const nameAr of lists.entities) await prisma.entity.upsert({ where: { nameAr }, update: {}, create: { nameAr } });

  for (const [i, u] of ORG_UNITS.entries()) {
    const parentId = u.parent ? (await prisma.orgUnit.findUniqueOrThrow({ where: { code: u.parent } })).id : null;
    const data = { nameAr: u.nameAr, level: u.level, parentId, sortOrder: i + 1 };
    await prisma.orgUnit.upsert({ where: { code: u.code }, update: data, create: { code: u.code, ...data } });
  }

  const types = await prisma.projectType.findMany();
  for (const t of types) {
    if (!LEGISLATION_TYPES.includes(t.code)) continue;
    await upsertRule(prisma, t.id, null, LEGISLATION_TARGET_DAYS);
    if (t.hasNature) await upsertRule(prisma, t.id, 'NON_LEGISLATIVE', NON_LEGISLATIVE_TARGET_DAYS);
  }

  // Mailboxes with a part in the workflow, and the wording rules for classification (kept if already there).
  for (const m of MAILBOX_ROLES) await prisma.mailboxRole.upsert({ where: { address: m.address }, update: {}, create: m });
  for (const r of classificationRules) {
    await prisma.classificationRule.upsert({
      where: { phrase_target_value_scope: { phrase: r.phrase, target: r.target, value: r.value, scope: r.scope } },
      update: {}, create: { ...r, note: r.note || null },
    });
  }

  // The mailbox agent acts through this account (events show it as «المساعد الذكي»).
  await prisma.user.upsert({
    where: { email: AGENT_EMAIL },
    update: {},
    create: { email: AGENT_EMAIL, displayName: 'المساعد الذكي', role: 'ASSISTANT' },
  });

  const adminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL;
  if (adminEmail) {
    await prisma.user.upsert({
      where: { email: adminEmail.toLowerCase() },
      update: { role: 'ADMIN' },
      create: { email: adminEmail.toLowerCase(), displayName: process.env.BOOTSTRAP_ADMIN_NAME ?? 'مدير النظام', role: 'ADMIN' },
    });
  }
}

async function upsertRule(prisma: PrismaClient, typeId: number, nature: 'NON_LEGISLATIVE' | null, workingDays: number) {
  const existing = await prisma.slaRule.findFirst({ where: { typeId, nature } });
  if (existing) await prisma.slaRule.update({ where: { id: existing.id }, data: { workingDays } });
  else await prisma.slaRule.create({ data: { typeId, nature, workingDays } });
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedReference(prisma)
    .then(() => console.log('Reference data loaded.'))
    .finally(() => prisma.$disconnect());
}
