const pool = require('../db');

// Built-in standard protocols
const DEFAULT_PROTOCOLS = [
  { code: 'RJ45', label: 'RJ45 / Network / PoE', color: '#3b82f6', tag: 'RJ45' },
  { code: 'HDMI', label: 'HDMI Video', color: '#2dd4bf', tag: 'HDMI' },
  { code: 'POWER', label: 'AC/DC Power', color: '#ef4444', tag: 'PWR' },
  { code: 'USB', label: 'USB 2.0/3.0/C', color: '#06b6d4', tag: 'USB' },
  { code: 'AUDIO', label: 'Analog / Balanced Audio', color: '#f59e0b', tag: 'AUD' },
  { code: 'RS232', label: 'RS232 Serial Control', color: '#10b981', tag: 'RS232' },
  { code: 'IR', label: 'Infrared Control (IR)', color: '#22c55e', tag: 'IR' },
  { code: 'SDI', label: '3G-SDI / BNC', color: '#0ea5e9', tag: 'SDI' },
  { code: 'DP', label: 'DisplayPort', color: '#8b5cf6', tag: 'DP' },
  { code: 'DVI', label: 'DVI Digital Video', color: '#a855f7', tag: 'DVI' },
  { code: 'VGA', label: 'VGA Analog', color: '#64748b', tag: 'VGA' },
  { code: 'FIBER', label: 'Optical Fiber', color: '#ec4899', tag: 'FIBER' }
];

// In-memory fallback cache (ordered newest to oldest)
let memoryProtocols = DEFAULT_PROTOCOLS.map((p, idx) => ({
  id: idx + 1,
  code: p.code,
  label: p.label,
  color: p.color,
  tag: p.tag || p.code,
  is_active: 1,
  created_at: new Date().toISOString()
})).reverse(); // reverse so newest index is at the top

// Ensure cad_protocols table exists and seed defaults if empty
const initProtocolsTable = () => {
  const createSql = `
    CREATE TABLE IF NOT EXISTS \`cad_protocols\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`code\` VARCHAR(50) NOT NULL UNIQUE,
      \`label\` VARCHAR(150) NOT NULL,
      \`color\` VARCHAR(50) NOT NULL,
      \`tag\` VARCHAR(50) NULL,
      \`is_active\` TINYINT(1) DEFAULT 1,
      \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;

  pool.query(createSql, (err) => {
    if (err) {
      console.warn('[CAD-BE] Notice: cad_protocols table init error (using memory cache):', err.message);
      return;
    }

    pool.query('SELECT COUNT(*) AS count FROM `cad_protocols`', (cntErr, rows) => {
      if (!cntErr && rows && rows[0].count === 0) {
        const seedSql = 'INSERT IGNORE INTO `cad_protocols` (`code`, `label`, `color`, `tag`) VALUES ?';
        const values = DEFAULT_PROTOCOLS.map(p => [p.code, p.label, p.color, p.tag || p.code]);
        pool.query(seedSql, [values], (seedErr) => {
          if (!seedErr) console.log('[CAD-BE] Seeded default signal protocols into cad_protocols');
        });
      }
    });
  });
};
initProtocolsTable();

// GET /api/protocols - List all protocols (Latest on top)
exports.getProtocols = (req, res) => {
  const sql = 'SELECT * FROM `cad_protocols` WHERE `is_active` = 1 ORDER BY `id` DESC';
  pool.query(sql, (err, rows) => {
    if (err || !rows || rows.length === 0) {
      return res.json({
        success: true,
        count: memoryProtocols.length,
        protocols: memoryProtocols,
        data: memoryProtocols
      });
    }

    // Keep memory cache updated
    memoryProtocols = [...rows];

    return res.json({
      success: true,
      count: rows.length,
      protocols: rows,
      data: rows
    });
  });
};

// POST /api/protocols - Add a new signal protocol (places latest at top)
exports.createProtocol = (req, res) => {
  let { code, label, color, tag } = req.body;

  if (!code || !code.trim()) {
    return res.status(400).json({ success: false, message: 'Protocol code / key is required' });
  }

  code = code.trim().toUpperCase();
  label = label && label.trim() ? label.trim() : code;
  color = color && color.trim() ? color.trim() : '#06b6d4';
  tag = tag && tag.trim() ? tag.trim().toUpperCase() : code.substring(0, 5);

  const newProtoObj = {
    id: Date.now(),
    code,
    label,
    color,
    tag,
    is_active: 1,
    created_at: new Date().toISOString()
  };

  // Prepend to in-memory cache so latest record is on TOP
  const existingIdx = memoryProtocols.findIndex(p => p.code === code);
  if (existingIdx > -1) {
    memoryProtocols.splice(existingIdx, 1);
  }
  memoryProtocols.unshift(newProtoObj);

  const sql = `
    INSERT INTO \`cad_protocols\` (\`code\`, \`label\`, \`color\`, \`tag\`, \`is_active\`)
    VALUES (?, ?, ?, ?, 1)
    ON DUPLICATE KEY UPDATE
      \`label\` = VALUES(\`label\`),
      \`color\` = VALUES(\`color\`),
      \`tag\` = VALUES(\`tag\`),
      \`is_active\` = 1,
      \`updated_at\` = CURRENT_TIMESTAMP
  `;

  pool.query(sql, [code, label, color, tag], (err, result) => {
    if (err) {
      console.warn('[CAD-BE] DB query warning for createProtocol:', err.message);
    }
    return res.status(201).json({
      success: true,
      message: `Signal protocol "${code}" created successfully`,
      data: newProtoObj,
      protocol: newProtoObj
    });
  });
};

// PUT /api/protocols/:code - Edit / Update a signal protocol
exports.updateProtocol = (req, res) => {
  const oldCode = (req.params.code || '').trim().toUpperCase();
  let { newCode, label, color, tag } = req.body;

  if (!oldCode) {
    return res.status(400).json({ success: false, message: 'Current protocol code is required' });
  }

  newCode = (newCode || oldCode).trim().toUpperCase();
  label = label ? label.trim() : oldCode;
  color = color ? color.trim() : '#06b6d4';
  tag = tag ? tag.trim().toUpperCase() : newCode.substring(0, 5);

  // Update in memory cache and bring to top
  const memIdx = memoryProtocols.findIndex(p => p.code === oldCode);
  const updatedObj = {
    id: memIdx > -1 ? memoryProtocols[memIdx].id : Date.now(),
    code: newCode,
    label,
    color,
    tag,
    is_active: 1,
    updated_at: new Date().toISOString()
  };

  if (memIdx > -1) {
    memoryProtocols.splice(memIdx, 1);
  }
  memoryProtocols.unshift(updatedObj); // latest updated at top

  const sql = `
    UPDATE \`cad_protocols\`
    SET \`code\` = ?, \`label\` = ?, \`color\` = ?, \`tag\` = ?, \`updated_at\` = CURRENT_TIMESTAMP
    WHERE \`code\` = ?
  `;

  pool.query(sql, [newCode, label, color, tag, oldCode], (err, result) => {
    if (err) {
      console.warn('[CAD-BE] DB query warning for updateProtocol:', err.message);
    }
    return res.json({
      success: true,
      message: `Signal protocol "${oldCode}" updated successfully`,
      oldCode,
      data: updatedObj,
      protocol: updatedObj
    });
  });
};

// DELETE /api/protocols/:code - Delete a signal protocol
exports.deleteProtocol = (req, res) => {
  const code = (req.params.code || '').trim().toUpperCase();
  if (!code) {
    return res.status(400).json({ success: false, message: 'Protocol code is required' });
  }

  // Remove from in-memory cache
  memoryProtocols = memoryProtocols.filter(p => p.code !== code);

  const sql = 'DELETE FROM `cad_protocols` WHERE `code` = ?';
  pool.query(sql, [code], (err, result) => {
    if (err) {
      console.warn('[CAD-BE] DB query warning for deleteProtocol:', err.message);
    }
    return res.json({
      success: true,
      message: `Signal protocol "${code}" deleted successfully`
    });
  });
};
