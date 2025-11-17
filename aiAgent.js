const { spawn, exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');
const { promisify } = require('util');
const execAsync = promisify(exec);
const HistoryService = require('./services/history');
const SnapshotService = require('./services/snapshots');
const TaskService = require('./services/tasks');

class AIAgent {
  constructor(projectPath, historyDir, preferredCLI = null, model = null) {
    this.projectPath = projectPath;
    this.historyDir = historyDir;
    this.isRunning = false;
    this.availableCLI = null;
    this.preferredCLI = preferredCLI;
    this.model = model;
    this.historyService = new HistoryService(projectPath);
    this.snapshotService = new SnapshotService(projectPath);
    this.taskService = new TaskService(projectPath);
  }

  async checkAvailableCLI() {
    if (this.availableCLI) return this.availableCLI;

    // If preferred CLI specified, try that first
    if (this.preferredCLI) {
      try {
        const { stdout } = await execAsync(`which ${this.preferredCLI} 2>/dev/null || where ${this.preferredCLI} 2>nul`, { 
          timeout: 5000,
          env: process.env 
        });
        if (stdout.trim()) {
          this.availableCLI = this.preferredCLI;
          this.cliPath = stdout.trim();
          console.log(`[AI_AGENT] Using preferred CLI: ${this.preferredCLI} at ${this.cliPath}`);
          return this.preferredCLI;
        }
      } catch (e) {
        console.log(`[AI_AGENT] Preferred CLI ${this.preferredCLI} not found, falling back`);
      }
    }

    // Check for copilot
    try {
      const { stdout } = await execAsync('which copilot 2>/dev/null || where copilot 2>nul', { 
        timeout: 5000,
        env: process.env 
      });
      if (stdout.trim()) {
        this.availableCLI = 'copilot';
        this.cliPath = stdout.trim();
        return 'copilot';
      }
    } catch (e) {
      // copilot not found via which/where
    }

    // Check for opencode
    try {
      const { stdout } = await execAsync('which opencode 2>/dev/null || where opencode 2>nul', { 
        timeout: 5000,
        env: process.env 
      });
      if (stdout.trim()) {
        this.availableCLI = 'opencode';
        this.cliPath = stdout.trim();
        return 'opencode';
      }
    } catch (e) {
      // opencode not found
    }

    // Check for gemini
    try {
      const { stdout } = await execAsync('which gemini 2>/dev/null || where gemini 2>nul', { 
        timeout: 5000,
        env: process.env 
      });
      if (stdout.trim()) {
        this.availableCLI = 'gemini';
        this.cliPath = stdout.trim();
        return 'gemini';
      }
    } catch (e) {
      // gemini not found
    }

    return null;
  }

  async getOpenCodeModels() {
    try {
      const { stdout } = await execAsync('opencode models 2>/dev/null', {
        timeout: 10000,
        env: process.env
      });
      
      const models = stdout.trim().split('\n')
        .filter(line => line.startsWith('opencode/'))
        .map(line => line.trim());
      
      return models;
    } catch (e) {
      console.log('[AI_AGENT] Error fetching opencode models:', e.message);
      return [];
    }
  }



  async executeCommand(prompt, onOutput, onComplete, onProcessCreated = null) {
    if (this.isRunning) {
      return { error: 'Agent is already running' };
    }

    try {
      await this.historyService.bootstrap();
      await this.taskService.init();
    } catch (error) {
      console.error('[AI_AGENT] Bootstrap error:', error);
      return { error: `Failed to initialize history: ${error.message}` };
    }

    const preWorkResult = await this.historyService.preWorkHook();
    if (preWorkResult.gaps && preWorkResult.gaps.length > 0) {
      onOutput({ 
        type: 'stdout', 
        data: `[HISTORY] Healed ${preWorkResult.gaps.length} gap(s) in history\n` 
      });
    }

    const cli = await this.checkAvailableCLI();
    
    if (!cli) {
      this.isRunning = false;
      const errorMsg = `
⚠️  No AI CLI found!

Please install one of the following:

1. GitHub Copilot CLI (recommended):
   npm install -g @githubnext/github-copilot-cli
   copilot  # authenticate

2. Google Gemini CLI:
   npm install -g @google/generative-ai-cli
   gemini  # authenticate

After installation, restart the server and try again.

For now, you can manually create files in the project directory:
${this.projectPath}
`;
      
      onOutput({ type: 'stderr', data: errorMsg });
      onComplete({ 
        code: 127, 
        output: '', 
        errorOutput: errorMsg,
        error: 'No AI CLI available'
      });
      
      return { error: 'No AI CLI found. Please install copilot or gemini CLI.' };
    }

    this.isRunning = true;
    const historyNum = await this.historyService.getNextNumber();
    const historyPath = path.join(this.historyDir, `${historyNum}.md`);
    
    let output = '';
    let errorOutput = '';
    
    // Setup raw log file
    const rawLogPath = path.join(this.historyDir, 'logs', `${historyNum}.log`);
    const logsDir = path.join(this.historyDir, 'logs');
    
    // Create logs directory
    try {
      await fs.mkdir(logsDir, { recursive: true });
    } catch (err) {
      console.error('[AI_AGENT] Failed to create logs directory:', err);
    }
    
    // Create log file with header
    const logHeader = `=============================================================================
AI Agent Raw Log - Entry ${historyNum}
=============================================================================
CLI: ${cli}
Model: ${this.model || 'auto'}
Timestamp: ${new Date().toISOString()}
Project: ${this.projectPath}
Prompt: ${prompt}
=============================================================================

`;
    
    try {
      await fs.writeFile(rawLogPath, logHeader);
      console.log(`[AI_AGENT] Raw log created: ${rawLogPath}`);
    } catch (err) {
      console.error('[AI_AGENT] Failed to create log file:', err);
    }
    
    const lastEntries = await this.historyService.getLastEntries(3);
    const historySummaries = lastEntries.map(e => `## ${e.file}\n${e.content}`).join('\n\n');

    const enrichedPrompt = `
Previous work summaries:
${historySummaries}

Current task:
${prompt}

After completing the task, provide a summary in your response that includes:
- What was done
- What files were created/modified
- Any important decisions or issues encountered
- Next steps (if any)

DO NOT write to any history file yourself. Just include the summary in your final output.
`;

    let command, args;

    // Use the full path we found
    const cliPath = this.cliPath || cli;

    // Configure command based on available CLI
    if (cli === 'copilot') {
      command = cliPath;
      args = [
        '-p',
        enrichedPrompt,
        '--allow-all-tools',
        '--add-dir',
        this.projectPath
      ];
      onOutput({ type: 'stdout', data: `🤖 Using GitHub Copilot CLI (${cliPath})...\n\n` });
    } else if (cli === 'gemini') {
      command = cliPath;
      args = [
        '-p',
        enrichedPrompt,
        '-y'  // YOLO mode for auto-approval
      ];
      
      // Add model flag if specified
      if (this.model && this.model !== 'auto') {
        args.push('-m', this.model);
        onOutput({ type: 'stdout', data: `🤖 Using Google Gemini CLI (${cliPath}) with model ${this.model}...\n\n` });
      } else {
        onOutput({ type: 'stdout', data: `🤖 Using Google Gemini CLI (${cliPath})...\n\n` });
      }
    } else if (cli === 'opencode') {
      command = cliPath;
      args = ['run'];
      
      // Add model flag if specified
      if (this.model && this.model !== 'auto') {
        args.push('-m', this.model);
        onOutput({ type: 'stdout', data: `🤖 Using OpenCode CLI (${cliPath}) with model ${this.model}...\n\n` });
      } else {
        onOutput({ type: 'stdout', data: `🤖 Using OpenCode CLI (${cliPath})...\n\n` });
      }
    }

    const agent = spawn(command, args, {
      cwd: this.projectPath,
      shell: false,
      env: process.env
    });

    // Store process for stopping capability
    if (onProcessCreated) {
      onProcessCreated(agent);
    }

    // For OpenCode, write prompt to stdin
    if (cli === 'opencode') {
      agent.stdin.write(enrichedPrompt);
      agent.stdin.end();
    }

    // Add timeout to prevent hanging processes
    const timeout = setTimeout(() => {
      if (agent && !agent.killed) {
        console.log('[AI_AGENT] Killing process due to timeout');
        agent.kill('SIGTERM');
        setTimeout(() => {
          if (agent && !agent.killed) {
            agent.kill('SIGKILL');
          }
        }, 5000); // Force kill after 5 seconds
      }
    }, 120000); // 2 minutes timeout

    // Handle spawn errors immediately
    agent.on('error', (error) => {
      this.isRunning = false;
      console.error('[AI_AGENT] Spawn error:', error);
      
      const errorMsg = `
⚠️  Failed to spawn ${cli} CLI: ${error.message}

Possible causes:
1. The CLI was just installed (restart the server)
2. The CLI is not in your PATH
3. Insufficient permissions

Debug steps:
1. Test in terminal: ${command} --version
2. Check path: which ${cli} (Linux/Mac) or where ${cli} (Windows)
3. Restart the server after installing CLI

Full path used: ${command}
`;
      
      onOutput({ type: 'stderr', data: errorMsg });
      onComplete({ 
        code: 127,
        error: error.message, 
        output, 
        errorOutput: errorOutput + errorMsg
      });
    });

    agent.stdout.on('data', (data) => {
      try {
        const text = data.toString();
        output += text;
        
        // Append to raw log file
        fs.appendFile(rawLogPath, text).catch(err => {
          console.error('[AI_AGENT] Failed to append stdout to log:', err);
        });
        
        try {
          onOutput({ type: 'stdout', data: text });
        } catch (callbackError) {
          console.error('[AI_AGENT] Error in onOutput callback:', callbackError);
        }
      } catch (error) {
        console.error('[AI_AGENT] Error processing stdout:', error);
      }
    });

    agent.stderr.on('data', (data) => {
      try {
        const text = data.toString();
        errorOutput += text;
        
        // Append to raw log file with marker
        fs.appendFile(rawLogPath, `[STDERR] ${text}`).catch(err => {
          console.error('[AI_AGENT] Failed to append stderr to log:', err);
        });
        
        try {
          onOutput({ type: 'stderr', data: text });
        } catch (callbackError) {
          console.error('[AI_AGENT] Error in onOutput callback:', callbackError);
        }
      } catch (error) {
        console.error('[AI_AGENT] Error processing stderr:', error);
      }
    });

    agent.on('close', async (code, signal) => {
      clearTimeout(timeout);
      this.isRunning = false;
      console.log(`[AI_AGENT] Process closed with code ${code}, signal ${signal}`);
      
      // Append final status to raw log
      const logFooter = `
=============================================================================
Process completed
Exit Code: ${code}
Signal: ${signal}
Duration: ${((Date.now() - Date.now()) / 1000).toFixed(2)}s
Output Length: ${output.length} chars
Error Output Length: ${errorOutput.length} chars
=============================================================================
`;
      
      try {
        await fs.appendFile(rawLogPath, logFooter);
        console.log(`[AI_AGENT] Raw log completed: ${rawLogPath}`);
      } catch (err) {
        console.error('[AI_AGENT] Failed to append log footer:', err);
      }
      
      try {
        if (code !== 0) {
          const errorContent = this.historyService.generateErrorContent(historyNum, {
            code,
            signal,
            errorOutput,
            cli: this.availableCLI,
            model: this.model,
            prompt
          });
          await this.historyService.writeEntryAtomic(historyNum, errorContent);
          console.log(`[AI_AGENT] Error history written to entry ${historyNum}`);
        } else {
          // Write success entry using our history service
          const successContent = this.historyService.generateSuccessContent(historyNum, {
            cli: this.availableCLI,
            model: this.model,
            prompt,
            output
          });
          await this.historyService.writeEntryAtomic(historyNum, successContent);
          console.log(`[AI_AGENT] Success history written to entry ${historyNum}`);
          
          // Sync tasks from the entry we just wrote
          try {
            const historyContent = await fs.readFile(historyPath, 'utf-8');
            const tasksAdded = await this.taskService.syncFromHistory(historyNum, historyContent);
            if (tasksAdded > 0) {
              console.log(`[AI_AGENT] Added ${tasksAdded} tasks from history entry ${historyNum}`);
            }
          } catch (error) {
            console.error('[AI_AGENT] Error syncing tasks:', error.message);
          }

          const shouldSnapshot = await this.snapshotService.shouldTakeSnapshot(10);
          if (shouldSnapshot) {
            try {
              await this.snapshotService.createSnapshot('auto');
            } catch (error) {
              console.error('[AI_AGENT] Error creating snapshot:', error.message);
            }
          }
        }

        onComplete({ 
          code, 
          signal,
          output, 
          errorOutput, 
          historyPath: code === 0 ? historyPath : null 
        });
      } catch (callbackError) {
        console.error('[AI_AGENT] Error in onComplete callback:', callbackError);
        console.error('Stack:', callbackError.stack);
      }
    });

    agent.on('disconnect', () => {
      console.log('[AI_AGENT] Process disconnected');
    });

    agent.on('exit', (code, signal) => {
      console.log(`[AI_AGENT] Process exited with code ${code}, signal ${signal}`);
    });

    return { 
      success: true, 
      historyNum, 
      cli,
      model: this.model || 'auto'
    };
  }
  
  async getHealth() {
    return await this.historyService.getHealth();
  }

  async cleanupTempFiles() {
    return await this.historyService.cleanupTempFiles();
  }

  async listSnapshots() {
    return await this.snapshotService.listSnapshots();
  }

  async createManualSnapshot() {
    return await this.snapshotService.createSnapshot('manual');
  }

  async getTasks(status = null) {
    return await this.taskService.getTasks(status);
  }

  async updateTaskStatus(taskId, status) {
    return await this.taskService.updateTaskStatus(taskId, status);
  }
}

module.exports = AIAgent;
