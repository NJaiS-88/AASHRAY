-- AlterTable
ALTER TABLE "MissionRouteState" ADD COLUMN IF NOT EXISTS "rejectedRoutesData" JSONB,
ADD COLUMN IF NOT EXISTS "allCandidatesData" JSONB;
