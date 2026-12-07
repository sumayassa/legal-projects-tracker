-- Response-time targets are set per department and request kind (26 Nov 2026), no longer per project type.
-- The old type rules are removed; إدارة التشريعات المحلية gets 20 working days for دراسة تشريع and 5 for
-- طلب رأي تشريعي أو تزويد بقوانين أو مستندات. Other departments have no target until their targets are sent.
DELETE FROM "SlaRule";
ALTER TABLE "SlaRule" DROP CONSTRAINT "SlaRule_typeId_fkey";
DROP INDEX "SlaRule_typeId_nature_key";
ALTER TABLE "SlaRule" DROP COLUMN "typeId";
ALTER TABLE "SlaRule" ADD COLUMN "orgUnitId" INTEGER NOT NULL;
CREATE UNIQUE INDEX "SlaRule_orgUnitId_nature_key" ON "SlaRule"("orgUnitId", "nature");
ALTER TABLE "SlaRule" ADD CONSTRAINT "SlaRule_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
INSERT INTO "SlaRule" ("orgUnitId", nature, "workingDays")
SELECT u.id, v.nature::"Nature", v.days FROM "OrgUnit" u
CROSS JOIN (VALUES ('LEGISLATIVE', 20), ('NON_LEGISLATIVE', 5)) v(nature, days)
WHERE u.code = 'DEPT_LOCAL_LEGISLATION';

-- Who works on what, read from the emails.
ALTER TABLE "Project" ADD COLUMN "workers" JSONB;
ALTER TABLE "ProjectMember" ADD COLUMN "task" TEXT;

-- تشريعي / غير تشريعي now describes the request (دراسة تشريع / طلب رأي أو تزويد بقوانين أو مستندات), not what the
-- instrument is about, so the old wording rules for the kind are removed (the seed adds the new ones).
DELETE FROM "ClassificationRule" WHERE target = 'NATURE' AND phrase IN ('تشكيل مجلس إدارة', 'إعادة تشكيل مجلس إدارة', 'تشكيل مجلس أمناء', 'تشكيل مجلس الأمناء', 'إعادة تشكيل مجلس أمناء', 'إعادة تشكيل مجلس الأمناء', 'تشكيل لجنة', 'تعيين', 'بتعيين', 'إعفاء', 'ندب', 'تسمية ممثل', 'ترقية', 'اعتماد دليل', 'تنظيم إجراءات', 'اعتماد لائحة', 'اعتماد سياسة', 'اعتماد إجراءات', 'الرسوم', 'احتساب', 'تحصيل', 'تفويض الصلاحيات', 'تفويض صلاحيات', 'تعديل بعض أحكام', 'بشأن تنظيم');
