-- 관제(Admin Board) 집계용
-- buyerId/offererId: 거래 뒤 Card.ownerId가 바뀌어도 구매자·교환 제시자를 남긴다. 이전 행은 null로 둔다
-- createdAt 인덱스: 날짜별 집계용

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "buyerId" TEXT;

-- AlterTable
ALTER TABLE "Exchange" ADD COLUMN     "offererId" TEXT;

-- CreateIndex
CREATE INDEX "User_createdAt_idx" ON "User"("createdAt");

-- CreateIndex
CREATE INDEX "ImageData_createdAt_idx" ON "ImageData"("createdAt");

-- CreateIndex
CREATE INDEX "Card_createdAt_idx" ON "Card"("createdAt");

-- CreateIndex
CREATE INDEX "Sale_createdAt_idx" ON "Sale"("createdAt");

-- CreateIndex
CREATE INDEX "Sale_status_closedAt_idx" ON "Sale"("status", "closedAt");

-- CreateIndex
CREATE INDEX "Exchange_createdAt_idx" ON "Exchange"("createdAt");

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Exchange" ADD CONSTRAINT "Exchange_offererId_fkey" FOREIGN KEY ("offererId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

