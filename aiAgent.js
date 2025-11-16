const { spawn, exec } = require('child_process');
const fs = require('fs').promises;
const path = require('path');
const { promisify } = require('util');
const execAsync = promisify(exec);

class AIAgent {
  constructor(projectPath, historyDir, preferredCLI = null, model = null) {
    this.projectPath = projectPath;
    this.historyDir = historyDir;
    this.isRunning = false;
    this.availableCLI = null;
    this.preferredCLI = preferredCLI; // 'copilot', 'gemini', or 'opencode'
    this.model = model; // model name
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

  async getNextHistoryNumber() {
    try {
      const files = await fs.readdir(this.historyDir);
      const mdFiles = files.filter(f => f.endsWith('.md'));
      const numbers = mdFiles.map(f => parseInt(f.replace('.md', ''))).filter(n => !isNaN(n));
      return numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
    } catch (error) {
      return 1;
    }
  }

  async getHistorySummaries() {
    try {
      const files = await fs.readdir(this.historyDir);
      const mdFiles = files.filter(f => f.endsWith('.md')).sort((a, b) => {
        return parseInt(a.replace('.md', '')) - parseInt(b.replace('.md', ''));
      });

      const summaries = [];
      for (const file of mdFiles.slice(-5)) {
        const content = await fs.readFile(path.join(this.historyDir, file), 'utf-8');
        summaries.push(`## ${file}\n${content}`);
      }

      return summaries.join('\n\n');
    } catch (error) {
      return '';
    }
  }

  async executeCommand(prompt, onOutput, onComplete) {
    if (this.isRunning) {
      return { error: 'Agent is already running' };
    }

    // Check for available CLI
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
    const historyNum = await this.getNextHistoryNumber();
    const historyPath = path.join(this.historyDir, `${historyNum}.md`);
    const historySummaries = await this.getHistorySummaries();

    const enrichedPrompt = `
Previous work summaries:
${historySummaries}

Current task:
${prompt}

After completing the task, write a summary to ${historyPath} that includes:
- What was done
- What files were created/modified
- Any important decisions or issues encountered
`;

    let output = '';
    let errorOutput = '';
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
        try {
          onOutput({ type: 'stderr', data: text });
        } catch (callbackError) {
          console.error('[AI_AGENT] Error in onOutput callback:', callbackError);
        }
      } catch (error) {
        console.error('[AI_AGENT] Error processing stderr:', error);
      }
    });

    agent.on('close', (code, signal) => {
      clearTimeout(timeout);
      this.isRunning = false;
      console.log(`[AI_AGENT] Process closed with code ${code}, signal ${signal}`);
      
      try {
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
}

module.exports = AIAgent;
