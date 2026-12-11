-- AlterTable
ALTER TABLE "MasterType" ADD COLUMN     "section" TEXT NOT NULL DEFAULT 'OTHER';

-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "checklist" JSONB;

-- AlterTable
ALTER TABLE "Service" ADD COLUMN     "documentGroupId" UUID;

-- CreateTable
CREATE TABLE "DocumentGroup" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "description" TEXT,
    "items" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomFieldSet" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "entity" TEXT NOT NULL,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "groupUpdate" TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomFieldSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RiskConfig" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "subject" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RiskConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentGroup_tenantId_code_key" ON "DocumentGroup"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "CustomFieldSet_tenantId_entity_key" ON "CustomFieldSet"("tenantId", "entity");

-- CreateIndex
CREATE UNIQUE INDEX "RiskConfig_tenantId_subject_key" ON "RiskConfig"("tenantId", "subject");

-- AddForeignKey
ALTER TABLE "Service" ADD CONSTRAINT "Service_documentGroupId_fkey" FOREIGN KEY ("documentGroupId") REFERENCES "DocumentGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
