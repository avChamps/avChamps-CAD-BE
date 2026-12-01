-- 006_create_cad_protocols_table.sql
-- Create Signal Protocols table for AV CAD

CREATE TABLE IF NOT EXISTS `cad_protocols` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `code` VARCHAR(50) NOT NULL UNIQUE,
  `label` VARCHAR(150) NOT NULL,
  `color` VARCHAR(50) NOT NULL,
  `tag` VARCHAR(50) NULL,
  `is_active` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed default standard signal protocols
INSERT IGNORE INTO `cad_protocols` (`code`, `label`, `color`, `tag`) VALUES
('RJ45', 'RJ45 / Network / PoE', '#3b82f6', 'RJ45'),
('HDMI', 'HDMI Video', '#2dd4bf', 'HDMI'),
('POWER', 'AC/DC Power', '#ef4444', 'PWR'),
('USB', 'USB 2.0/3.0/C', '#06b6d4', 'USB'),
('AUDIO', 'Analog / Balanced Audio', '#f59e0b', 'AUD'),
('RS232', 'RS232 Serial Control', '#10b981', 'RS232'),
('IR', 'Infrared Control (IR)', '#22c55e', 'IR'),
('SDI', '3G-SDI / BNC', '#0ea5e9', 'SDI'),
('DP', 'DisplayPort', '#8b5cf6', 'DP'),
('DVI', 'DVI Digital Video', '#a855f7', 'DVI'),
('VGA', 'VGA Analog', '#64748b', 'VGA'),
('FIBER', 'Optical Fiber', '#ec4899', 'FIBER');
