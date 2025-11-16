const fs = require('fs').promises;
const path = require('path');

class SnapshotService {
  constructor(projectPath) {
    this.projectPath = projectPath;
    this.snapshotsDir = path.join(projectPath, 'history', 'snapshots');
  }

  async init() {
    await fs.mkdir(this.snapshotsDir, { recursive: true });
  }

  async createSnapshot(reason = 'manual') {
    await this.init();
    
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const snapshotPath = path.join(this.snapshotsDir, `fs-${timestamp}.json`);
    
    const tree = await this.buildFileTree(this.projectPath);
    const historyCount = await this.countHistoryEntries();
    
    const snapshot = {
      version: 1,
      timestamp: new Date().toISOString(),
      reason,
      tree,
      historyCount,
      stats: {
        totalFiles: this.countFiles(tree),
        totalDirs: this.countDirs(tree)
      }
    };

    const tmpPath = snapshotPath + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
    await fs.rename(tmpPath, snapshotPath);

    console.log(`[SNAPSHOT] Created: ${path.basename(snapshotPath)}`);
    
    await this.cleanupOldSnapshots();
    
    return { path: snapshotPath, snapshot };
  }

  async buildFileTree(dirPath, relativeTo = this.projectPath) {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const tree = {};

    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'history') {
        continue;
      }

      const fullPath = path.join(dirPath, entry.name);
      const relativePath = path.relative(relativeTo, fullPath);

      if (entry.isDirectory()) {
        tree[entry.name] = {
          type: 'directory',
          children: await this.buildFileTree(fullPath, relativeTo)
        };
      } else {
        const stats = await fs.stat(fullPath);
        tree[entry.name] = {
          type: 'file',
          size: stats.size,
          modified: stats.mtime.toISOString()
        };
      }
    }

    return tree;
  }

  countFiles(tree) {
    let count = 0;
    for (const key in tree) {
      if (tree[key].type === 'file') {
        count++;
      } else if (tree[key].children) {
        count += this.countFiles(tree[key].children);
      }
    }
    return count;
  }

  countDirs(tree) {
    let count = 0;
    for (const key in tree) {
      if (tree[key].type === 'directory') {
        count++;
        if (tree[key].children) {
          count += this.countDirs(tree[key].children);
        }
      }
    }
    return count;
  }

  async countHistoryEntries() {
    try {
      const historyDir = path.join(this.projectPath, 'history');
      const files = await fs.readdir(historyDir);
      return files.filter(f => /^\d+\.md$/.test(f)).length;
    } catch {
      return 0;
    }
  }

  async listSnapshots() {
    try {
      await this.init();
      const files = await fs.readdir(this.snapshotsDir);
      const snapshots = files
        .filter(f => f.startsWith('fs-') && f.endsWith('.json'))
        .sort()
        .reverse();

      const details = [];
      for (const file of snapshots) {
        try {
          const content = await fs.readFile(path.join(this.snapshotsDir, file), 'utf-8');
          const data = JSON.parse(content);
          details.push({
            file,
            timestamp: data.timestamp,
            reason: data.reason,
            stats: data.stats
          });
        } catch (error) {
          console.error(`[SNAPSHOT] Error reading ${file}:`, error.message);
        }
      }

      return details;
    } catch {
      return [];
    }
  }

  async getSnapshot(filename) {
    const snapshotPath = path.join(this.snapshotsDir, filename);
    const content = await fs.readFile(snapshotPath, 'utf-8');
    return JSON.parse(content);
  }

  async cleanupOldSnapshots(keepCount = 10) {
    const snapshots = await this.listSnapshots();
    
    if (snapshots.length > keepCount) {
      const toDelete = snapshots.slice(keepCount);
      
      for (const snapshot of toDelete) {
        try {
          await fs.unlink(path.join(this.snapshotsDir, snapshot.file));
          console.log(`[SNAPSHOT] Deleted old snapshot: ${snapshot.file}`);
        } catch (error) {
          console.error(`[SNAPSHOT] Error deleting ${snapshot.file}:`, error.message);
        }
      }
      
      return toDelete.length;
    }
    
    return 0;
  }

  async shouldTakeSnapshot(changeCount) {
    const snapshots = await this.listSnapshots();
    
    if (snapshots.length === 0) return true;
    
    const lastSnapshot = snapshots[0];
    const lastSnapshotDate = new Date(lastSnapshot.timestamp);
    const hoursSinceLastSnapshot = (Date.now() - lastSnapshotDate) / (1000 * 60 * 60);
    
    if (hoursSinceLastSnapshot > 24) return true;
    
    if (changeCount > 15) return true;
    
    return false;
  }
}

module.exports = SnapshotService;
