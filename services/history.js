const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');

class HistoryService {
  constructor(projectPath) {
    this.projectPath = projectPath;
    this.historyDir = path.join(projectPath, 'history');
    this.indexPath = path.join(this.historyDir, 'index.json');
  }

  async bootstrap() {
    await fs.mkdir(this.historyDir, { recursive: true });
    
    const zeroPath = path.join(this.historyDir, '0.md');
    try {
      await fs.access(zeroPath);
    } catch {
      const content = this.generateBootstrapContent();
      await this.writeEntryAtomic(0, content);
    }

    await this.ensureIndex();
  }

  async ensureIndex() {
    try {
      await fs.access(this.indexPath);
      const index = await this.readIndex();
      if (!this.validateIndex(index)) {
        await this.rebuildIndex();
      }
    } catch {
      await this.rebuildIndex();
    }
  }

  async readIndex() {
    try {
      const content = await fs.readFile(this.indexPath, 'utf-8');
      return JSON.parse(content);
    } catch {
      return null;
    }
  }

  validateIndex(index) {
    if (!index || typeof index.last !== 'number' || !Array.isArray(index.entries)) {
      return false;
    }
    
    const expectedChecksum = this.calculateChecksum(index.entries);
    return index.checksum === expectedChecksum;
  }

  calculateChecksum(entries) {
    const data = entries.join(',');
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  async rebuildIndex() {
    const files = await this.listFiles();
    const entries = files
      .map(f => parseInt(f.replace('.md', '')))
      .filter(n => !isNaN(n))
      .sort((a, b) => a - b);
    
    const index = {
      last: entries.length > 0 ? Math.max(...entries) : 0,
      entries,
      checksum: this.calculateChecksum(entries),
      version: 1,
      updatedAt: new Date().toISOString()
    };

    await this.writeIndexAtomic(index);
    return index;
  }

  async writeIndexAtomic(index) {
    const tmpPath = this.indexPath + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(index, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.indexPath);
  }

  async getNextNumber() {
    const index = await this.readIndex();
    if (!index) {
      await this.rebuildIndex();
      return await this.getNextNumber();
    }
    return index.last + 1;
  }

  async writeEntryAtomic(num, content) {
    const tmpPath = path.join(this.historyDir, `tmp-${num}.md`);
    const finalPath = path.join(this.historyDir, `${num}.md`);
    
    await fs.writeFile(tmpPath, content, 'utf-8');
    await fs.rename(tmpPath, finalPath);

    const index = await this.readIndex();
    if (index) {
      if (!index.entries.includes(num)) {
        index.entries.push(num);
        index.entries.sort((a, b) => a - b);
      }
      index.last = Math.max(index.last, num);
      index.checksum = this.calculateChecksum(index.entries);
      index.updatedAt = new Date().toISOString();
      await this.writeIndexAtomic(index);
    }
  }

  async healGaps() {
    const files = await this.listFiles();
    const numbers = files
      .map(f => parseInt(f.replace('.md', '')))
      .filter(n => !isNaN(n))
      .sort((a, b) => a - b);
    
    if (numbers.length === 0) return [];

    const gaps = [];
    for (let i = 0; i < numbers.length - 1; i++) {
      const current = numbers[i];
      const next = numbers[i + 1];
      if (next - current > 1) {
        for (let missing = current + 1; missing < next; missing++) {
          gaps.push(missing);
        }
      }
    }

    for (const gap of gaps) {
      const content = this.generateGapContent(gap);
      await this.writeEntryAtomic(gap, content);
    }

    if (gaps.length > 0) {
      await this.rebuildIndex();
    }

    return gaps;
  }

  async listFiles() {
    try {
      const files = await fs.readdir(this.historyDir);
      return files
        .filter(f => /^\d+\.md$/.test(f))
        .sort((a, b) => {
          return parseInt(a.replace('.md', '')) - parseInt(b.replace('.md', ''));
        });
    } catch {
      return [];
    }
  }

  async getLastEntries(n = 3) {
    const files = await this.listFiles();
    const lastN = files.slice(-n);
    
    const entries = [];
    for (const file of lastN) {
      try {
        const content = await fs.readFile(path.join(this.historyDir, file), 'utf-8');
        entries.push({ file, content });
      } catch (error) {
        console.error(`[HISTORY] Error reading ${file}:`, error.message);
      }
    }
    
    return entries;
  }

  async preWorkHook() {
    await this.bootstrap();
    const gaps = await this.healGaps();
    
    if (gaps.length > 0) {
      console.log(`[HISTORY] Healed ${gaps.length} gaps:`, gaps);
    }

    const index = await this.readIndex();
    if (!index || !this.validateIndex(index)) {
      console.log('[HISTORY] Index invalid, rebuilding...');
      await this.rebuildIndex();
    }

    return { gaps, healthy: true };
  }

  async getHealth() {
    try {
      const index = await this.readIndex();
      const files = await this.listFiles();
      const isValid = index && this.validateIndex(index);
      
      const numbers = files
        .map(f => parseInt(f.replace('.md', '')))
        .filter(n => !isNaN(n))
        .sort((a, b) => a - b);

      const gaps = [];
      for (let i = 0; i < numbers.length - 1; i++) {
        const current = numbers[i];
        const next = numbers[i + 1];
        if (next - current > 1) {
          for (let missing = current + 1; missing < next; missing++) {
            gaps.push(missing);
          }
        }
      }

      return {
        healthy: isValid && gaps.length === 0,
        lastEntry: index ? index.last : 0,
        totalEntries: files.length,
        gaps,
        indexValid: isValid,
        historyExists: files.length > 0
      };
    } catch (error) {
      return {
        healthy: false,
        error: error.message
      };
    }
  }

  generateBootstrapContent() {
    return `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: bootstrap
---

# Entry 0

## Project Initialization

Project created and history system initialized.

## System Information
- History version: 1
- Initial setup completed
`;
  }

  generateGapContent(num) {
    return `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: gap-heal
---

# Entry ${num}

## Auto-Generated Entry

This history entry was missing and has been automatically generated to maintain chronological consistency.

**Note:** This is a placeholder entry created by the history healing system.
`;
  }

  generateErrorContent(num, data) {
    const { code, signal, errorOutput, cli, model, prompt } = data;
    const logFile = `logs/${num}.log`;
    
    return `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: error
CLI: ${cli || 'unknown'}
Model: ${model || 'auto'}
Exit-Code: ${code}
Signal: ${signal || 'none'}
Raw-Log: ${logFile}
---

# Entry ${num}

## Error Encountered

The agent encountered an error while executing this task.

### Command Details
- **CLI Used:** ${cli || 'unknown'}
- **Model:** ${model || 'auto'}
- **Exit Code:** ${code}
- **Signal:** ${signal || 'none'}
- **Raw Log:** \`${logFile}\`

### Task Prompt
\`\`\`
${prompt || 'N/A'}
\`\`\`

### Error Output
\`\`\`
${errorOutput || 'No error output captured'}
\`\`\`

### What This Means
${code === null && signal === 'SIGTERM' ? 
  '- The agent was **stopped manually** by the user (Stop button clicked)\n- This is not an error - it was intentionally terminated' :
  code === 127 ? 
  '- CLI command not found or failed to spawn\n- The CLI may not be installed or not in PATH' :
  code > 0 ?
  '- The agent encountered an error during execution\n- Check the raw log file for complete details' :
  '- The agent was terminated by a signal\n- This may be due to timeout or system interruption'
}

### Recovery Suggestions
1. Check the **raw log file** at \`history/${logFile}\` for complete agent output
2. ${code === null && signal === 'SIGTERM' ? 
     'If you stopped it intentionally, you can ignore this entry' :
     'Review the error output above for specific issues'}
3. Verify the CLI is properly configured
4. ${code === null && signal === 'SIGTERM' ?
     'Resume with a new prompt when ready' :
     'Try running the task again with corrections'}

## Next Steps
- ${code === null && signal === 'SIGTERM' ?
     'Continue with the next task' :
     'Review and fix the issues identified above'}
`;
  }

  generateSuccessContent(num, data) {
    const { cli, model, prompt, output } = data;
    const logFile = `logs/${num}.log`;
    
    return `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: success
CLI: ${cli || 'unknown'}
Model: ${model || 'auto'}
Exit-Code: 0
Raw-Log: ${logFile}
---

# Entry ${num}

## Task Completed Successfully

### Command Details
- **CLI Used:** ${cli || 'unknown'}
- **Model:** ${model || 'auto'}
- **Status:** ✅ Success
- **Raw Log:** \`${logFile}\`

### Task Prompt
\`\`\`
${prompt || 'N/A'}
\`\`\`

### Summary
${this.extractSummaryFromOutput(output)}

## Next Steps
${this.extractNextStepsFromOutput(output)}

---

**Note:** Complete agent output and reasoning steps are available in \`history/${logFile}\`
`;
  }

  extractSummaryFromOutput(output) {
    if (!output) return 'Task completed successfully.';
    
    const lines = output.split('\n');
    const summaryLines = [];
    let inSummary = false;
    
    for (const line of lines) {
      if (line.toLowerCase().includes('summary') || line.toLowerCase().includes('what was done')) {
        inSummary = true;
        continue;
      }
      if (inSummary && line.trim() && !line.startsWith('#')) {
        summaryLines.push(line);
      }
      if (summaryLines.length > 10) break;
    }
    
    return summaryLines.length > 0 ? summaryLines.join('\n') : 'Task completed successfully.';
  }

  extractNextStepsFromOutput(output) {
    if (!output) return '- Continue with next task';
    
    const lines = output.split('\n');
    const nextSteps = [];
    let inNextSteps = false;
    
    for (const line of lines) {
      if (line.toLowerCase().includes('next step')) {
        inNextSteps = true;
        continue;
      }
      if (inNextSteps && line.trim() && line.startsWith('-')) {
        nextSteps.push(line);
      }
      if (nextSteps.length > 5) break;
    }
    
    return nextSteps.length > 0 ? nextSteps.join('\n') : '- Continue with next task';
  }

  async cleanupTempFiles() {
    try {
      const files = await fs.readdir(this.historyDir);
      const tempFiles = files.filter(f => f.startsWith('tmp-'));
      
      for (const file of tempFiles) {
        try {
          await fs.unlink(path.join(this.historyDir, file));
          console.log(`[HISTORY] Cleaned up temp file: ${file}`);
        } catch (error) {
          console.error(`[HISTORY] Error cleaning ${file}:`, error.message);
        }
      }
      
      return tempFiles.length;
    } catch {
      return 0;
    }
  }
}

module.exports = HistoryService;
