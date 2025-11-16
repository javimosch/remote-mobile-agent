const express = require('express');
const { requireAuth } = require('../middleware/auth');
const Project = require('../models/Project');
const fs = require('fs').promises;
const path = require('path');
const { loadIgnorePatterns, shouldIgnore } = require('../ignorePatterns');
const router = express.Router();

const DATA_DIR = path.join(__dirname, '..', 'data');

router.use(requireAuth);

async function getProjectPath(projectId, userId) {
  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    throw new Error('Project not found');
  }
  return path.join(DATA_DIR, project.normalizedName);
}

router.get('/:projectId/tree', async (req, res) => {
  try {
    console.log('[FILES] Getting tree for project:', req.params.projectId);
    const projectPath = await getProjectPath(req.params.projectId, req.session.userId);
    console.log('[FILES] Project path:', projectPath);
    
    // Load ignore patterns
    const ignorePatterns = await loadIgnorePatterns(projectPath);
    
    async function buildTree(dirPath, relativePath = '') {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      const tree = [];

      console.log(`[FILES] Reading directory: ${dirPath}, found ${entries.length} entries`);

      for (const entry of entries) {
        // Skip ignored files/directories
        if (shouldIgnore(entry.name, ignorePatterns)) {
          console.log(`[FILES] Ignoring: ${entry.name}`);
          continue;
        }
        
        const entryPath = path.join(dirPath, entry.name);
        const relPath = path.join(relativePath, entry.name);

        if (entry.isDirectory()) {
          const children = await buildTree(entryPath, relPath);
          console.log(`[FILES] Directory: ${entry.name}, children: ${children.length}`);
          tree.push({
            name: entry.name,
            path: relPath,
            type: 'directory',
            children: children
          });
        } else {
          const stats = await fs.stat(entryPath);
          console.log(`[FILES] File: ${entry.name}, size: ${stats.size} bytes`);
          tree.push({
            name: entry.name,
            path: relPath,
            type: 'file',
            size: stats.size
          });
        }
      }

      return tree;
    }

    const tree = await buildTree(projectPath);
    console.log('[FILES] Tree built, root items:', tree.length);
    console.log('[FILES] Filtered tree size:', JSON.stringify(tree).length, 'bytes');
    res.json(tree);
  } catch (error) {
    console.error('[FILES] Get tree error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.get('/:projectId/file', async (req, res) => {
  try {
    const projectPath = await getProjectPath(req.params.projectId, req.session.userId);
    const filePath = path.join(projectPath, req.query.path || '');
    
    if (!filePath.startsWith(projectPath)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const content = await fs.readFile(filePath, 'utf-8');
    res.json({ content, path: req.query.path });
  } catch (error) {
    console.error('Read file error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.post('/:projectId/file', async (req, res) => {
  try {
    const projectPath = await getProjectPath(req.params.projectId, req.session.userId);
    const { path: filePath, content } = req.body;
    
    if (!filePath) {
      return res.status(400).json({ error: 'File path required' });
    }

    const fullPath = path.join(projectPath, filePath);
    
    if (!fullPath.startsWith(projectPath)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, content || '', 'utf-8');
    
    res.json({ success: true, path: filePath });
  } catch (error) {
    console.error('Write file error:', error);
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:projectId/file', async (req, res) => {
  try {
    const projectPath = await getProjectPath(req.params.projectId, req.session.userId);
    const filePath = path.join(projectPath, req.query.path || '');
    
    if (!filePath.startsWith(projectPath)) {
      return res.status(403).json({ error: 'Access denied' });
    }

    await fs.unlink(filePath);
    res.json({ success: true });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
