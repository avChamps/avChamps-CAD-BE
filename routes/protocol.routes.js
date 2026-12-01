const express = require('express');
const router = express.Router();
const protocolController = require('../controllers/protocol.controller');

// GET /api/protocols - List all signal protocols (newest on top)
router.get('/', protocolController.getProtocols);

// POST /api/protocols - Create a new signal protocol
router.post('/', protocolController.createProtocol);

// PUT /api/protocols/:code - Edit / Update a signal protocol
router.put('/:code', protocolController.updateProtocol);

// DELETE /api/protocols/:code - Delete a signal protocol
router.delete('/:code', protocolController.deleteProtocol);

module.exports = router;
