-- AlterTable: add nullable bucketName metadata column to Document and StaffDocument
-- Safe and additive: preserves all existing rows and relationships.
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "bucketName" TEXT;
ALTER TABLE "StaffDocument" ADD COLUMN IF NOT EXISTS "bucketName" TEXT;
