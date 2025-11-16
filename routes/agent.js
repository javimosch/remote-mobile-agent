const express = require('express');
const router = express.Router();
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

const checkAuth = (req, res, next) => {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  next();
};

// Get available models for OpenCode
router.get('/opencode-models', checkAuth, async (req, res) => {
  try {
    const { stdout } = await execAsync('opencode models 2>/dev/null', {
      timeout: 10000,
      env: process.env
    });
    
    const models = stdout.trim().split('\n')
      .filter(line => line.trim().length > 0 && line.includes('/'))
      .map(line => line.trim());
    
    res.json({ models });
  } catch (error) {
    console.error('[API] Error fetching opencode models:', error.message);
    res.json({ models: [], error: 'OpenCode CLI not available or error fetching models' });
  }
});

module.exports = router;
