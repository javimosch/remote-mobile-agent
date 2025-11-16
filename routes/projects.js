const express = require('express');
const Project = require('../models/Project');
const { requireAuth } = require('../middleware/auth');
const fs = require('fs').promises;
const path = require('path');
const HistoryService = require('../services/history');
const router = express.Router();

const DATA_DIR = path.join(__dirname, '..', 'data');

function normalizeProjectName(name) {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

router.use(requireAuth);

router.get('/', async (req, res) => {
  try {
    const projects = await Project.find({ userId: req.session.userId });
    res.json(projects);
  } catch (error) {
    console.error('Get projects error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/', async (req, res) => {
  try {
    const { name } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Project name required' });
    }

    const normalizedName = normalizeProjectName(name);
    const projectPath = path.join(DATA_DIR, normalizedName);

    await fs.mkdir(projectPath, { recursive: true });
    
    const historyService = new HistoryService(projectPath);
    await historyService.bootstrap();
    console.log('[PROJECT] History bootstrapped for:', normalizedName);

    const project = await Project.create({
      name,
      normalizedName,
      userId: req.session.userId
    });

    res.json(project);
  } catch (error) {
    console.error('Create project error:', error);
    if (error.code === 11000) {
      res.status(400).json({ error: 'Project already exists' });
    } else {
      res.status(500).json({ error: 'Server error' });
    }
  }
});

router.get('/:id', async (req, res) => {
  try {
    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });
    
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json(project);
  } catch (error) {
    console.error('Get project error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const project = await Project.findOneAndDelete({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });
    
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    await fs.rm(projectPath, { recursive: true, force: true });

    res.json({ success: true });
  } catch (error) {
    console.error('Delete project error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
