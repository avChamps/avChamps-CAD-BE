const pool = require('../db');

const DEFAULT_CATEGORIES = [
  'Displays & Visual Systems',
  'Audio Equipment',
  'Cameras & Video Capture',
  'Video Processing & Distribution',
  'Control Systems',
  'Networking & AV over IP',
  'Video Conferencing',
  'Power Management',
  'Mounting & Rack Systems',
  'Cables & Connectivity',
  'Streaming & Recording',
  'Specialised AV Systems'
];

// Memory cache ordered with latest records at the TOP
let memoryCategories = DEFAULT_CATEGORIES.map((c, i) => ({
  id: i + 1,
  name: c,
  is_active: 1,
  created_at: new Date(Date.now() - (DEFAULT_CATEGORIES.length - i) * 1000).toISOString()
})).reverse(); // newest ID on top

// Ensure cad_categories table exists and seed defaults if empty
const initCategoriesTable = () => {
  const createSql = `
    CREATE TABLE IF NOT EXISTS \`cad_categories\` (
      \`id\` INT AUTO_INCREMENT PRIMARY KEY,
      \`name\` VARCHAR(150) NOT NULL UNIQUE,
      \`sub_categories\` JSON NULL,
      \`is_active\` TINYINT(1) DEFAULT 1,
      \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;
  pool.query(createSql, (err) => {
    if (err) {
      console.warn('[CAD-BE] Notice: cad_categories table init warning:', err.message);
      return;
    }
    // Check if table is empty, seed defaults
    pool.query('SELECT COUNT(*) AS count FROM `cad_categories`', (cntErr, rows) => {
      if (!cntErr && rows && rows[0].count === 0) {
        const seedSql = 'INSERT IGNORE INTO `cad_categories` (`name`) VALUES ?';
        const values = DEFAULT_CATEGORIES.map(c => [c]);
        pool.query(seedSql, [values], (seedErr) => {
          if (!seedErr) console.log('[CAD-BE] Seeded default categories into cad_categories');
        });
      }
    });
  });
};
initCategoriesTable();

// GET /api/categories - List all categories (ORDER BY id DESC: Latest on TOP)
exports.getCategories = (req, res) => {
  const sql = 'SELECT * FROM `cad_categories` WHERE `is_active` = 1 ORDER BY `id` DESC';
  pool.query(sql, (err, rows) => {
    if (err) {
      console.warn('[CAD-BE] Error querying cad_categories, using memory cache:', err.message);
      const catNames = memoryCategories.map(c => c.name);
      return res.json({
        success: true,
        count: catNames.length,
        categories: catNames,
        data: memoryCategories
      });
    }

    if (!rows || rows.length === 0) {
      const catNames = memoryCategories.map(c => c.name);
      return res.json({
        success: true,
        count: catNames.length,
        categories: catNames,
        data: memoryCategories
      });
    }

    memoryCategories = [...rows];
    const catNames = rows.map(r => r.name);
    return res.json({
      success: true,
      count: catNames.length,
      categories: catNames,
      data: rows
    });
  });
};

// POST /api/categories - Create/add new category (placed at TOP)
exports.createCategory = (req, res) => {
  const { name, subCategory } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: 'Category name is required' });
  }
  const cleanName = name.trim();

  const newObj = {
    id: Date.now(),
    name: cleanName,
    sub_categories: subCategory ? [subCategory.trim()] : [],
    is_active: 1,
    created_at: new Date().toISOString()
  };

  // Prepend to memory cache so latest added record is at the TOP
  const existingIdx = memoryCategories.findIndex(c => c.name.toLowerCase() === cleanName.toLowerCase());
  if (existingIdx > -1) {
    memoryCategories.splice(existingIdx, 1);
  }
  memoryCategories.unshift(newObj);

  const sql = 'INSERT INTO `cad_categories` (`name`, `is_active`) VALUES (?, 1) ON DUPLICATE KEY UPDATE `is_active` = 1';
  pool.query(sql, [cleanName], (err, result) => {
    if (err) {
      console.warn('[CAD-BE] Notice: DB insert warning for category:', err.message);
    }
    return res.status(201).json({
      success: true,
      message: `Category "${cleanName}" created successfully`,
      category: cleanName,
      subCategory: subCategory ? subCategory.trim() : null,
      data: newObj
    });
  });
};

// PUT /api/categories/:name - Update / Rename category
exports.updateCategory = (req, res) => {
  const oldName = req.params.name;
  const { newName } = req.body;
  if (!oldName || !newName || !newName.trim()) {
    return res.status(400).json({ success: false, message: 'Old category name and newName are required' });
  }
  const cleanNewName = newName.trim();

  // Update in memory cache and bring to top
  const memIdx = memoryCategories.findIndex(c => c.name.toLowerCase() === oldName.toLowerCase());
  const updatedObj = {
    id: memIdx > -1 ? memoryCategories[memIdx].id : Date.now(),
    name: cleanNewName,
    is_active: 1,
    updated_at: new Date().toISOString()
  };
  if (memIdx > -1) {
    memoryCategories.splice(memIdx, 1);
  }
  memoryCategories.unshift(updatedObj); // latest updated at top

  const sql = 'UPDATE `cad_categories` SET `name` = ? WHERE `name` = ?';
  pool.query(sql, [cleanNewName, oldName], (err, result) => {
    if (err) {
      console.warn('[CAD-BE] Notice: DB update warning for category:', err.message);
    }
    // Also cascade rename in cad_equipment if any
    pool.query('UPDATE `cad_equipment` SET `category` = ? WHERE `category` = ?', [cleanNewName, oldName], (eqErr) => {
      if (eqErr) console.warn('[CAD-BE] Notice: cad_equipment category update warning:', eqErr.message);
    });
    return res.json({
      success: true,
      message: `Category "${oldName}" renamed to "${cleanNewName}"`,
      oldName,
      newName: cleanNewName,
      data: updatedObj
    });
  });
};

// DELETE /api/categories/:name - Delete category
exports.deleteCategory = (req, res) => {
  const name = req.params.name;
  if (!name) return res.status(400).json({ success: false, message: 'Category name is required' });

  // Remove from memory cache
  memoryCategories = memoryCategories.filter(c => c.name.toLowerCase() !== name.toLowerCase());

  const sql = 'DELETE FROM `cad_categories` WHERE `name` = ?';
  pool.query(sql, [name], (err) => {
    if (err) console.warn('[CAD-BE] DB delete warning for category:', err.message);
    return res.json({ success: true, message: `Category "${name}" deleted` });
  });
};
