-- AlterTable
ALTER TABLE "Request" ADD COLUMN     "cancelReason" TEXT,
ADD COLUMN     "cancelRequestedAt" TIMESTAMP(3),
ADD COLUMN     "fastTrack" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "deferredUntil" TIMESTAMP(3),
ADD COLUMN     "holdKind" TEXT NOT NULL DEFAULT 'APPLICANT',
ADD COLUMN     "holdReason" TEXT;

-- CreateIndex
CREATE INDEX "Task_tenantId_status_deferredUntil_idx" ON "Task"("tenantId", "status", "deferredUntil");
