const express = require('express');
const router = express.Router();
const categoryController = require('../controllers/category.controller');

// GET /api/categories - List all categories
router.get('/', categoryController.getCategories);

// POST /api/categories - Create/add new category
router.post('/', categoryController.createCategory);

// PUT /api/categories/:name - Update / Rename category
router.put('/:name', categoryController.updateCategory);

// DELETE /api/categories/:name - Delete category
router.delete('/:name', categoryController.deleteCategory);

module.exports = router;
