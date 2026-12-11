-- AlterTable
ALTER TABLE "FileObject" ADD COLUMN     "requestId" UUID;

-- CreateIndex
CREATE INDEX "FileObject_requestId_idx" ON "FileObject"("requestId");

