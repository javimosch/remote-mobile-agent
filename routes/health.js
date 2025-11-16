const express = require('express');
const Project = require('../models/Project');
const { requireAuth } = require('../middleware/auth');
const path = require('path');
const router = express.Router();

const DATA_DIR = path.join(__dirname, '..', 'data');

router.use(requireAuth);

router.get('/:id/health', async (req, res) => {
  try {
    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    const AIAgent = require('../aiAgent');
    
    const agent = new AIAgent(projectPath, path.join(projectPath, 'history'));
    const health = await agent.getHealth();

    const snapshots = await agent.listSnapshots();
    const tasks = await agent.getTasks();

    res.json({
      projectId: project._id,
      projectName: project.name,
      health,
      snapshots: snapshots.length,
      tasks: {
        total: tasks.length,
        todo: tasks.filter(t => t.status === 'todo').length,
        doing: tasks.filter(t => t.status === 'doing').length,
        done: tasks.filter(t => t.status === 'done').length
      },
      lastChecked: new Date().toISOString()
    });
  } catch (error) {
    console.error('[HEALTH] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/snapshots', async (req, res) => {
  try {
    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    const AIAgent = require('../aiAgent');
    
    const agent = new AIAgent(projectPath, path.join(projectPath, 'history'));
    const snapshots = await agent.listSnapshots();

    res.json(snapshots);
  } catch (error) {
    console.error('[SNAPSHOTS] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:id/snapshots', async (req, res) => {
  try {
    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    const AIAgent = require('../aiAgent');
    
    const agent = new AIAgent(projectPath, path.join(projectPath, 'history'));
    const result = await agent.createManualSnapshot();

    res.json({ 
      success: true, 
      snapshot: result.snapshot,
      message: 'Snapshot created successfully' 
    });
  } catch (error) {
    console.error('[SNAPSHOTS] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:id/tasks', async (req, res) => {
  try {
    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    const AIAgent = require('../aiAgent');
    
    const agent = new AIAgent(projectPath, path.join(projectPath, 'history'));
    const status = req.query.status || null;
    const tasks = await agent.getTasks(status);

    res.json(tasks);
  } catch (error) {
    console.error('[TASKS] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.patch('/:id/tasks/:taskId', async (req, res) => {
  try {
    const { status } = req.body;
    
    if (!status || !['todo', 'doing', 'done'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const project = await Project.findOne({ 
      _id: req.params.id, 
      userId: req.session.userId 
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const projectPath = path.join(DATA_DIR, project.normalizedName);
    const AIAgent = require('../aiAgent');
    
    const agent = new AIAgent(projectPath, path.join(projectPath, 'history'));
    const task = await agent.updateTaskStatus(req.params.taskId, status);

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json(task);
  } catch (error) {
    console.error('[TASKS] Error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
