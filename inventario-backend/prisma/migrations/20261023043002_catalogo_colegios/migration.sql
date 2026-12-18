-- AlterTable
ALTER TABLE "School" ADD COLUMN     "codModular" TEXT,
ADD COLUMN     "department" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "level" TEXT,
ADD COLUMN     "ugel" TEXT;

-- CreateTable
CREATE TABLE "CatalogSchool" (
    "id" SERIAL NOT NULL,
    "codModular" TEXT NOT NULL,
    "anexo" TEXT NOT NULL DEFAULT '0',
    "name" TEXT NOT NULL,
    "level" TEXT,
    "management" TEXT,
    "department" TEXT,
    "province" TEXT,
    "district" TEXT,
    "ugel" TEXT,
    "address" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,

    CONSTRAINT "CatalogSchool_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CatalogSchool_codModular_anexo_key" ON "CatalogSchool"("codModular", "anexo");
