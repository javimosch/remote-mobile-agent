require('dotenv').config();
const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs').promises;
const AIAgent = require('./aiAgent');
const Project = require('./models/Project');
const { loadIgnorePatterns, shouldIgnore } = require('./ignorePatterns');

// Enhanced logging utility
const logger = {
  log: (level, category, message, data = {}) => {
    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: level.toUpperCase(),
      category,
      message,
      ...data
    };
    
    const logStr = `[${timestamp}] [${level.toUpperCase()}] [${category}] ${message}`;
    
    if (level === 'error') {
      console.error(logStr, data.error || '');
      if (data.stack) console.error(data.stack);
    } else if (level === 'warn') {
      console.warn(logStr, Object.keys(data).length > 0 ? JSON.stringify(data) : '');
    } else {
      console.log(logStr, Object.keys(data).length > 0 ? JSON.stringify(data) : '');
    }
  },
  
  info: (category, message, data) => logger.log('info', category, message, data),
  warn: (category, message, data) => logger.log('warn', category, message, data),
  error: (category, message, error) => logger.log('error', category, message, { 
    error: error.message, 
    stack: error.stack 
  }),
  debug: (category, message, data) => {
    if (process.env.DEBUG === 'true') {
      logger.log('debug', category, message, data);
    }
  }
};

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/remote-mobile-agent';
const SESSION_SECRET = process.env.SESSION_SECRET || 'dev-secret';

logger.info('STARTUP', 'Starting server', { port: PORT });

mongoose.connect(MONGODB_URI)
  .then(() => logger.info('DATABASE', 'Connected to MongoDB', { uri: MONGODB_URI.split('@')[1] || 'localhost' }))
  .catch(err => {
    logger.error('DATABASE', 'MongoDB connection error', err);
    process.exit(1);
  });

// Handle MongoDB disconnection
mongoose.connection.on('disconnected', () => {
  logger.warn('DATABASE', 'MongoDB disconnected');
});

mongoose.connection.on('reconnected', () => {
  logger.info('DATABASE', 'MongoDB reconnected');
});

const sessionMiddleware = session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGODB_URI }),
  cookie: { 
    maxAge: 1000 * 60 * 60 * 24 * 7,
    httpOnly: true
  }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(sessionMiddleware);

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/projects', require('./routes/projects'));
app.use('/api/files', require('./routes/files'));
app.use('/api/agent', require('./routes/agent'));
app.use('/api/health', require('./routes/health'));

const agents = new Map();
const runningProcesses = new Map(); // Store spawned processes for stopping
const wsClients = new Map();
const projectLocks = new Map();

// File system watcher to notify clients
const fsWatchers = new Map();
const fsIgnorePatterns = new Map(); // Store ignore patterns per project

function notifyFSChange(projectId) {
  logger.debug('FS', 'Notifying clients of file system change', { projectId });
  
  // Find all WS clients interested in this project
  wsClients.forEach((client, userId) => {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(JSON.stringify({
          type: 'fs_updated',
          projectId
        }));
        logger.debug('FS', 'Sent fs_updated to client', { userId, projectId });
      } catch (error) {
        logger.error('FS', 'Error sending fs_updated', error);
      }
    }
  });
}

async function watchProjectDirectory(projectPath, projectId) {
  if (fsWatchers.has(projectId)) {
    return; // Already watching
  }

  try {
    // Load ignore patterns for this project
    const ignorePatterns = await loadIgnorePatterns(projectPath);
    fsIgnorePatterns.set(projectId, ignorePatterns);
    
    const watcher = fs.watch(projectPath, { recursive: true }, (eventType, filename) => {
      if (filename) {
        // Check if file should be ignored
        const patterns = fsIgnorePatterns.get(projectId);
        if (patterns && shouldIgnore(filename, patterns)) {
          logger.debug('FS', 'Ignoring file system change', { 
            projectId, 
            filename,
            reason: 'matches ignore pattern'
          });
          return;
        }
        
        logger.debug('FS', 'File system change detected', { 
          projectId, 
          eventType, 
          filename 
        });
        notifyFSChange(projectId);
      }
    });

    fsWatchers.set(projectId, watcher);
    logger.info('FS', 'Started watching project directory', { 
      projectId, 
      projectPath,
      ignorePatterns: ignorePatterns.size 
    });
  } catch (error) {
    logger.error('FS', 'Error setting up file watcher', error);
  }
}

wss.on('connection', async (ws, req) => {
  const userId = req.session.userId;
  logger.info('WEBSOCKET', 'Client connected', { userId });

  if (!userId) {
    logger.warn('WEBSOCKET', 'Unauthorized connection attempt');
    ws.close(1008, 'Unauthorized');
    return;
  }

  // Track this client
  wsClients.set(userId, ws);

  ws.on('message', async (message) => {
    let data;
    try {
      data = JSON.parse(message);
      logger.debug('WEBSOCKET', 'Received message', { userId, type: data.type });
    } catch (error) {
      logger.error('WEBSOCKET', 'Invalid JSON in message', error);
      ws.send(JSON.stringify({ 
        type: 'error', 
        message: 'Invalid message format' 
      }));
      return;
    }
    
    try {
      if (data.type === 'chat') {
        const { projectId, prompt, cli, model } = data;
        
        if (projectLocks.get(projectId)) {
          logger.warn('AI_AGENT', 'Agent already running for project', { projectId });
          ws.send(JSON.stringify({ 
            type: 'error', 
            message: 'Agent is already running for this project. Please wait.' 
          }));
          return;
        }
        
        logger.info('AI_AGENT', 'Chat request', { 
          userId, 
          projectId, 
          promptLength: prompt?.length,
          cli: cli || 'copilot',
          model: model || 'auto'
        });
        
        const project = await Project.findOne({ _id: projectId, userId });
        if (!project) {
          logger.warn('AI_AGENT', 'Project not found', { userId, projectId });
          ws.send(JSON.stringify({ type: 'error', message: 'Project not found' }));
          return;
        }

        const projectPath = path.join(__dirname, 'data', project.normalizedName);
        const historyDir = path.join(projectPath, 'history');

        logger.debug('AI_AGENT', 'Project paths', { 
          projectPath, 
          historyDir, 
          projectName: project.normalizedName 
        });

        watchProjectDirectory(projectPath, projectId);

        // Always create a new agent with the current CLI/model selection
        // Don't use cached agent as CLI/model preferences may have changed
        logger.info('AI_AGENT', 'Creating agent instance', { projectId, cli, model });
        const agent = new AIAgent(projectPath, historyDir, cli, model);
        agents.set(projectId, agent);

        // Safe send function that checks connection state and handles errors
        const safeSend = (data) => {
          try {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify(data));
              return true;
            } else {
              logger.warn('AI_AGENT', 'WebSocket not open, cannot send message', { 
                readyState: ws ? ws.readyState : 'null',
                messageType: data.type 
              });
              return false;
            }
          } catch (error) {
            logger.error('AI_AGENT', 'Error in safeSend', error);
            return false;
          }
        };

        let result;
        try {
          projectLocks.set(projectId, true);
          
          result = await agent.executeCommand(
            prompt,
            (output) => {
              try {
                logger.debug('AI_AGENT', 'Output received', { outputType: output.type, dataLength: output.data?.length });
                safeSend({
                  type: 'agent_output',
                  projectId,
                  outputType: output.type,
                  data: output.data
                });
              } catch (error) {
                logger.error('AI_AGENT', 'Error in output callback', error);
              }
            },
            (result) => {
              try {
                logger.info('AI_AGENT', 'Task completed', { 
                  projectId, 
                  exitCode: result.code,
                  hasError: !!result.error 
                });
                
                projectLocks.delete(projectId);
                
                safeSend({
                  type: 'agent_complete',
                  projectId,
                  ...result
                });
                
                notifyFSChange(projectId);
              } catch (error) {
                logger.error('AI_AGENT', 'Error in completion callback', error);
              }
            },
            (process) => {
              // Store process for stopping capability
              runningProcesses.set(projectId, process);
            }
          );
        } catch (error) {
          logger.error('AI_AGENT', 'executeCommand threw error', error);
          projectLocks.delete(projectId);
          safeSend({ 
            type: 'error', 
            message: `Agent execution failed: ${error.message}` 
          });
          return;
        }

        if (result.error) {
          logger.error('AI_AGENT', 'Agent execution error', new Error(result.error));
          safeSend({ 
            type: 'error', 
            message: result.error 
          });
        } else if (result) {
          logger.info('AI_AGENT', 'Agent started', { 
            projectId, 
            historyNum: result.historyNum,
            cli: result.cli,
            model: result.model
          });
          safeSend({
            type: 'agent_started',
            projectId,
            historyNum: result.historyNum,
            cli: result.cli,
            model: result.model
          });
        }
      } else if (data.type === 'fs_refresh') {
        logger.debug('WEBSOCKET', 'Manual FS refresh requested', { 
          userId, 
          projectId: data.projectId 
        });
        try {
          ws.send(JSON.stringify({
            type: 'fs_updated',
            projectId: data.projectId
          }));
        } catch (error) {
          logger.error('WEBSOCKET', 'Error sending fs_refresh response', error);
        }
      } else if (data.type === 'stop_agent') {
        const { projectId } = data;
        logger.info('AI_AGENT', 'Stop agent requested', { userId, projectId });
        
        const process = runningProcesses.get(projectId);
        if (process && !process.killed) {
          try {
            process.kill('SIGTERM');
            setTimeout(() => {
              if (process && !process.killed) {
                process.kill('SIGKILL');
              }
            }, 5000);
            
            projectLocks.delete(projectId);
            runningProcesses.delete(projectId);
            
            ws.send(JSON.stringify({
              type: 'agent_stopped',
              projectId,
              message: 'Agent stopped successfully'
            }));
            
            logger.info('AI_AGENT', 'Agent stopped', { projectId });
          } catch (error) {
            logger.error('AI_AGENT', 'Error stopping agent', error);
            ws.send(JSON.stringify({
              type: 'error',
              message: `Failed to stop agent: ${error.message}`
            }));
          }
        } else {
          ws.send(JSON.stringify({
            type: 'info',
            message: 'No agent running for this project'
          }));
        }
      } else if (data.type === 'compact_history') {
        const { projectId, cli, model } = data;
        logger.info('AI_AGENT', 'Compact history requested', { userId, projectId, cli, model });
        
        if (projectLocks.get(projectId)) {
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Agent is running. Stop it first before compacting history.'
          }));
          return;
        }
        
        try {
          const project = await Project.findOne({ _id: projectId, userId });
          if (!project) {
            ws.send(JSON.stringify({ type: 'error', message: 'Project not found' }));
            return;
          }
          
          const projectPath = path.join(__dirname, 'data', project.normalizedName);
          const historyDir = path.join(projectPath, 'history');
          
          const agent = new AIAgent(projectPath, historyDir, cli, model);
          
          // Get all history entries (exclude 0.md as it's the bootstrap)
          const files = await fsPromises.readdir(historyDir);
          const mdFiles = files
            .filter(f => /^\d+\.md$/.test(f))
            .filter(f => f !== '0.md')  // Never compact the bootstrap entry
            .sort((a, b) => {
              return parseInt(a.replace('.md', '')) - parseInt(b.replace('.md', ''));
            });
          
          if (mdFiles.length === 0) {
            ws.send(JSON.stringify({
              type: 'info',
              message: 'Nothing to compact. History only has the bootstrap entry (0.md).'
            }));
            return;
          }
          
          if (mdFiles.length === 1) {
            ws.send(JSON.stringify({
              type: 'info',
              message: 'Nothing to compact. History has only one work entry.'
            }));
            return;
          }
          
          // Read all entries (excluding 0.md)
          let combinedContent = '';
          for (const file of mdFiles) {
            const content = await fsPromises.readFile(path.join(historyDir, file), 'utf-8');
            combinedContent += `\n\n--- ${file} ---\n${content}`;
          }
          
          ws.send(JSON.stringify({
            type: 'agent_output',
            projectId,
            outputType: 'stdout',
            data: '🔄 Compacting history... This may take a moment.\n\n'
          }));
          
          // Use AI to summarize
          const compactPrompt = `You are a history compactor. Below is the complete history of a project with multiple entries.

Your task:
1. Read and understand all the work that has been done
2. Create a comprehensive but concise summary that preserves all important information
3. Format it as a single history entry (1.md)

History content:
${combinedContent}

Please provide a single comprehensive summary that:
- Captures what was done across all entries
- Lists all files that were created/modified
- Preserves important decisions and issues
- Includes relevant next steps

Format the output as a proper history markdown file with sections.`;

          projectLocks.set(projectId, true);
          
          // Mark this as a special maintenance task - don't write history
          const compactOnComplete = async (result) => {
            try {
              projectLocks.delete(projectId);
              
              if (result.code === 0) {
                // Backup old history
                const backupDir = path.join(historyDir, 'backup-' + Date.now());
                await fsPromises.mkdir(backupDir, { recursive: true });
                
                for (const file of mdFiles) {
                  await fsPromises.rename(
                    path.join(historyDir, file),
                    path.join(backupDir, file)
                  );
                }
                
                // The agent's output IS the compacted summary
                const compactedContent = `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: compacted
CLI: ${cli}
Model: ${model || 'auto'}
---

# Entry 1

## Compacted History

${result.output}
`;
                
                const compactedPath = path.join(historyDir, '1.md');
                await fsPromises.writeFile(compactedPath, compactedContent);
                
                // Rebuild index - only 0.md and 1.md should exist
                await agent.historyService.rebuildIndex();
                
                ws.send(JSON.stringify({
                  type: 'agent_complete',
                  projectId,
                  code: 0,
                  message: `✅ History compacted! ${mdFiles.length} entries merged into 1.md. Backup saved in ${path.basename(backupDir)}`
                }));
                
                logger.info('AI_AGENT', 'History compacted', { 
                  projectId, 
                  entriesCompacted: mdFiles.length,
                  backupDir: path.basename(backupDir)
                });
              } else {
                ws.send(JSON.stringify({
                  type: 'error',
                  message: 'Failed to compact history. Check agent output for details.'
                }));
              }
            } catch (error) {
              projectLocks.delete(projectId);
              logger.error('AI_AGENT', 'Error in compact completion', error);
              ws.send(JSON.stringify({
                type: 'error',
                message: `Compact failed: ${error.message}`
              }));
            }
          };
          
          // Execute WITHOUT writing to history (no history file created for this operation)
          const compactAgent = await agent.checkAvailableCLI();
          if (!compactAgent) {
            ws.send(JSON.stringify({
              type: 'error',
              message: 'No AI CLI available'
            }));
            projectLocks.delete(projectId);
            return;
          }
          
          // Manually execute the compact without going through normal history flow
          const { spawn } = require('child_process');
          let command, args;
          
          if (compactAgent === 'copilot') {
            command = agent.cliPath || compactAgent;
            args = ['-p', compactPrompt, '--allow-all-tools', '--add-dir', projectPath];
          } else if (compactAgent === 'gemini') {
            command = agent.cliPath || compactAgent;
            args = ['-p', compactPrompt, '-y'];
            if (model && model !== 'auto') {
              args.push('-m', model);
            }
          } else if (compactAgent === 'opencode') {
            command = agent.cliPath || compactAgent;
            args = [];
            if (model && model !== 'auto') {
              args.push('-m', model);
            }
          }
          
          const compactProcess = spawn(command, args, {
            cwd: projectPath,
            shell: false,
            env: process.env
          });
          
          if (compactAgent === 'opencode') {
            compactProcess.stdin.write(compactPrompt);
            compactProcess.stdin.end();
          }
          
          let output = '';
          let errorOutput = '';
          
          compactProcess.stdout.on('data', (data) => {
            const text = data.toString();
            output += text;
            ws.send(JSON.stringify({
              type: 'agent_output',
              projectId,
              outputType: 'stdout',
              data: text
            }));
          });
          
          compactProcess.stderr.on('data', (data) => {
            const text = data.toString();
            errorOutput += text;
            ws.send(JSON.stringify({
              type: 'agent_output',
              projectId,
              outputType: 'stderr',
              data: text
            }));
          });
          
          compactProcess.on('close', async (code) => {
            await compactOnComplete({ code, output, errorOutput });
          });
          
          compactProcess.on('error', (error) => {
            logger.error('AI_AGENT', 'Compact process error', error);
            projectLocks.delete(projectId);
            ws.send(JSON.stringify({
              type: 'error',
              message: `Failed to start compact process: ${error.message}`
            }));
          });
          
        } catch (error) {
          projectLocks.delete(projectId);
          logger.error('AI_AGENT', 'Compact history error', error);
          ws.send(JSON.stringify({
            type: 'error',
            message: `Failed to compact history: ${error.message}`
          }));
        }
      } else {
        logger.warn('WEBSOCKET', 'Unknown message type', { 
          userId, 
          type: data.type 
        });
      }
    } catch (error) {
      logger.error('WEBSOCKET', 'Message handling error', error);
      
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ 
            type: 'error', 
            message: error.message || 'Internal server error'
          }));
        } catch (sendError) {
          logger.error('WEBSOCKET', 'Error sending error message', sendError);
        }
      }
    }
  });

  ws.on('error', (error) => {
    logger.error('WEBSOCKET', 'WebSocket error', error);
  });

  ws.on('close', (code, reason) => {
    logger.info('WEBSOCKET', 'Client disconnected', { 
      userId, 
      code, 
      reason: reason.toString() 
    });
    wsClients.delete(userId);
  });

  // Send initial connection confirmation
  try {
    ws.send(JSON.stringify({ type: 'connected' }));
  } catch (error) {
    logger.error('WEBSOCKET', 'Error sending connection confirmation', error);
  }
});

server.on('upgrade', (request, socket, head) => {
  logger.debug('WEBSOCKET', 'Upgrade request received');
  
  sessionMiddleware(request, {}, () => {
    cookieParser()(request, {}, () => {
      if (!request.session || !request.session.userId) {
        logger.warn('WEBSOCKET', 'Unauthorized upgrade attempt');
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      logger.debug('WEBSOCKET', 'Upgrading connection', { 
        userId: request.session.userId 
      });

      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    });
  });
});

// Global error handlers
process.on('uncaughtException', (error) => {
  logger.error('PROCESS', 'Uncaught exception - THIS SHOULD NOT HAPPEN', error);
  console.error('\n=== UNCAUGHT EXCEPTION ===');
  console.error('Error:', error.message);
  console.error('Stack:', error.stack);
  console.error('=========================\n');
  // Don't exit - we want to see the error but keep running
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('PROCESS', 'Unhandled rejection - THIS SHOULD NOT HAPPEN', new Error(String(reason)));
  console.error('\n=== UNHANDLED REJECTION ===');
  console.error('Reason:', reason);
  console.error('Promise:', promise);
  console.error('===========================\n');
  // Don't exit - we want to see the error but keep running
});

// Graceful shutdown
process.on('SIGINT', () => {
  logger.info('SHUTDOWN', 'SIGINT received, shutting down gracefully');
  
  // Close all file watchers
  fsWatchers.forEach((watcher, projectId) => {
    try {
      watcher.close();
      fsIgnorePatterns.delete(projectId); // Clean up ignore patterns
      logger.info('SHUTDOWN', 'Closed file watcher', { projectId });
    } catch (error) {
      logger.error('SHUTDOWN', 'Error closing watcher', error);
    }
  });
  
  // Close WebSocket server
  wss.close(() => {
    logger.info('SHUTDOWN', 'WebSocket server closed');
  });
  
  // Close HTTP server
  server.close(() => {
    logger.info('SHUTDOWN', 'HTTP server closed');
    
    // Close database connection
    mongoose.connection.close(false, () => {
      logger.info('SHUTDOWN', 'MongoDB connection closed');
      process.exit(0);
    });
  });
});

server.listen(PORT, () => {
  logger.info('STARTUP', 'Server ready', { 
    port: PORT,
    env: process.env.NODE_ENV || 'development',
    debug: process.env.DEBUG === 'true'
  });
  console.log(`\n✅ Server running on http://localhost:${PORT}\n`);
});
