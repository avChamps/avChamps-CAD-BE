-- ==============================================================================
-- Migration 005: Add IsAVProAdmin to avchamps.ProfileTable
-- Purpose: Separate AV Architect Pro Admin privileges from AVChamps general IsAdmin
-- ==============================================================================

-- 1. Alter avchamps.ProfileTable to add IsAVProAdmin (TINYINT 1, default 0)
ALTER TABLE `avchamps`.`ProfileTable`
ADD COLUMN `IsAVProAdmin` TINYINT(1) NOT NULL DEFAULT 0 AFTER `IsAdmin`;

-- 2. Optional: If your primary database context is already `avchamps`:
-- ALTER TABLE `ProfileTable` ADD COLUMN `IsAVProAdmin` TINYINT(1) NOT NULL DEFAULT 0 AFTER `IsAdmin`;

-- 3. Grant AV Architect Pro Admin access to specific administrative account(s):
-- UPDATE `avchamps`.`ProfileTable` SET `IsAVProAdmin` = 1 WHERE `EmailId` = 'admin@avchamps.com';
