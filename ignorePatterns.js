const fs = require('fs').promises;
const path = require('path');

// Default patterns to ignore (similar to .gitignore)
const DEFAULT_IGNORE_PATTERNS = [
  'node_modules',
  '.git',
  '.env',
  '.DS_Store',
  'dist',
  'build',
  'coverage',
  '.vscode',
  '.idea',
  '*.log',
  '.next',
  '.nuxt',
  '.cache',
  'tmp',
  'temp',
  '.history' // AI agent history
];

// Check if a path should be ignored
function shouldIgnore(filePath, ignorePatternsSet) {
  // Split path into parts
  const parts = filePath.split(path.sep);
  
  // Check each part against patterns
  for (const part of parts) {
    // Check exact matches
    if (ignorePatternsSet.has(part)) {
      return true;
    }
    
    // Check wildcard patterns (basic support for *.ext)
    for (const pattern of ignorePatternsSet) {
      if (pattern.startsWith('*.')) {
        const ext = pattern.slice(1); // Remove *
        if (part.endsWith(ext)) {
          return true;
        }
      }
    }
  }
  
  return false;
}

// Load .gitignore patterns from project
async function loadIgnorePatterns(projectPath) {
  const patterns = new Set(DEFAULT_IGNORE_PATTERNS);
  
  try {
    const gitignorePath = path.join(projectPath, '.gitignore');
    const content = await fs.readFile(gitignorePath, 'utf-8');
    
    content.split('\n').forEach(line => {
      line = line.trim();
      // Skip empty lines and comments
      if (line && !line.startsWith('#')) {
        // Remove leading slash
        if (line.startsWith('/')) {
          line = line.slice(1);
        }
        // Remove trailing slash
        if (line.endsWith('/')) {
          line = line.slice(0, -1);
        }
        patterns.add(line);
      }
    });
    
    console.log('[IGNORE] Loaded .gitignore patterns:', Array.from(patterns));
  } catch (error) {
    console.log('[IGNORE] No .gitignore found, using defaults');
  }
  
  return patterns;
}

module.exports = {
  DEFAULT_IGNORE_PATTERNS,
  shouldIgnore,
  loadIgnorePatterns
};
