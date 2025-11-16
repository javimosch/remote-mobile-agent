# Debugging & Logging Guide

## Overview

The POC now includes comprehensive logging to help debug issues. All logs include timestamps, categories, and structured data.

## Log Categories

### STARTUP
Server initialization and configuration
```
[2024-11-16T08:20:00.123Z] [INFO] [STARTUP] Starting server {"port":3000}
[2024-11-16T08:20:00.456Z] [INFO] [STARTUP] Server ready {"port":3000,"env":"development","debug":false}
```

### DATABASE
MongoDB connection status
```
[2024-11-16T08:20:00.789Z] [INFO] [DATABASE] Connected to MongoDB {"uri":"localhost"}
[2024-11-16T08:20:30.123Z] [WARN] [DATABASE] MongoDB disconnected
[2024-11-16T08:20:35.456Z] [INFO] [DATABASE] MongoDB reconnected
```

### WEBSOCKET
WebSocket connections and messages
```
[2024-11-16T08:21:00.123Z] [INFO] [WEBSOCKET] Client connected {"userId":"64a..."}
[2024-11-16T08:21:05.456Z] [DEBUG] [WEBSOCKET] Received message {"userId":"64a...","type":"chat"}
[2024-11-16T08:21:10.789Z] [INFO] [WEBSOCKET] Client disconnected {"userId":"64a...","code":1000}
```

### AI_AGENT
AI agent execution and lifecycle
```
[2024-11-16T08:22:00.123Z] [INFO] [AI_AGENT] Chat request {"userId":"64a...","projectId":"64b...","promptLength":45}
[2024-11-16T08:22:05.456Z] [INFO] [AI_AGENT] Creating new agent instance {"projectId":"64b..."}
[2024-11-16T08:22:10.789Z] [INFO] [AI_AGENT] Agent started {"projectId":"64b...","historyNum":1,"cli":"copilot"}
[2024-11-16T08:23:00.123Z] [INFO] [AI_AGENT] Task completed {"projectId":"64b...","exitCode":0,"hasError":false}
```

### FS (File System)
File system changes and watchers
```
[2024-11-16T08:22:15.123Z] [INFO] [FS] Started watching project directory {"projectId":"64b...","projectPath":"/path/to/project"}
[2024-11-16T08:22:20.456Z] [DEBUG] [FS] File system change detected {"projectId":"64b...","eventType":"change","filename":"index.js"}
[2024-11-16T08:22:20.789Z] [DEBUG] [FS] Notifying clients of file system change {"projectId":"64b..."}
```

### PROCESS
Process-level events
```
[2024-11-16T09:00:00.123Z] [ERROR] [PROCESS] Uncaught exception {"error":"...","stack":"..."}
[2024-11-16T09:00:05.456Z] [ERROR] [PROCESS] Unhandled rejection {"error":"...","stack":"..."}
[2024-11-16T09:00:10.789Z] [INFO] [SHUTDOWN] SIGINT received, shutting down gracefully
```

## Log Levels

### INFO
Normal operation events
- Server started
- Connections established
- Tasks completed successfully

### WARN
Warning conditions (non-critical)
- Unauthorized access attempts
- Database disconnections
- Unknown message types

### ERROR
Error conditions
- Failed database connections
- WebSocket errors
- Agent spawn failures
- Uncaught exceptions

### DEBUG
Detailed diagnostic information (disabled by default)
- Message contents
- File paths
- Process details

## Enabling Debug Logging

Edit `.env` file:
```bash
DEBUG=true
```

Then restart the server:
```bash
npm start
```

Debug logs include:
- Full message payloads
- File system events
- WebSocket message types
- Project paths and details

## Common Error Patterns

### 1. Server Crash with No Clear Error

**Log pattern:**
```
[ERROR] [PROCESS] Uncaught exception
```

**Causes:**
- Unhandled database disconnection
- Invalid data in WebSocket message
- File system permission issues

**Solution:**
Check the full error stack in logs, enable DEBUG mode for more details.

### 2. AI Agent Fails to Start

**Log pattern:**
```
[ERROR] [AI_AGENT] Spawn error: ENOENT
[AI_AGENT] Process closed with code 127
```

**Causes:**
- CLI not found in PATH
- CLI not installed
- Wrong path to CLI binary

**Solution:**
1. Check which CLI is detected in logs
2. Verify CLI installation: `which copilot` or `which gemini`
3. Restart server after installing CLI

### 3. WebSocket Connection Issues

**Log pattern:**
```
[WARN] [WEBSOCKET] Unauthorized upgrade attempt
```

**Causes:**
- Session expired
- Not logged in
- Cookie not sent

**Solution:**
1. Check if user is logged in
2. Clear browser cookies and login again
3. Check MongoDB connection (sessions stored there)

### 4. File System Not Updating

**Log pattern:**
```
[FS] File system change detected
[FS] Notifying clients of file system change
```

If these logs don't appear after AI creates files:
- File watcher may not be set up
- Project directory doesn't exist
- Permission issues

**Solution:**
1. Check project directory exists: `ls -la poc/data/`
2. Check file permissions
3. Restart server to reset watchers

## Monitoring in Real-Time

### Watch All Logs
```bash
cd poc
npm start
```

### Watch Specific Category (with grep)
```bash
npm start | grep "AI_AGENT"
npm start | grep "ERROR"
npm start | grep "WEBSOCKET"
```

### Save Logs to File
```bash
npm start 2>&1 | tee server.log
```

## Frontend Console Logs

The frontend also logs to browser console:

### Connection Events
```javascript
✅ WebSocket connected
✅ WebSocket session established
🔌 WebSocket disconnected
🔄 Attempting to reconnect WebSocket...
```

### Message Events
```javascript
📨 WS message: agent_started
📨 WS message: agent_output
📨 WS message: agent_complete
```

### File System Events
```javascript
🔄 Auto-refreshing file tree...
📁 File system updated, refreshing...
```

### Errors
```javascript
❌ WebSocket error: ...
```

## Log Analysis Tips

### Find All Errors
```bash
grep "ERROR" server.log
```

### Track AI Agent Sessions
```bash
grep "AI_AGENT.*Chat request" server.log
grep "AI_AGENT.*Task completed" server.log
```

### Monitor WebSocket Activity
```bash
grep "WEBSOCKET" server.log | grep -E "connected|disconnected"
```

### Check Database Status
```bash
grep "DATABASE" server.log
```

## Troubleshooting Workflow

1. **Check server is running**
   ```bash
   grep "Server ready" server.log
   ```

2. **Verify database connection**
   ```bash
   grep "Connected to MongoDB" server.log
   ```

3. **Check WebSocket connections**
   ```bash
   grep "WEBSOCKET.*Client connected" server.log
   ```

4. **Look for errors**
   ```bash
   grep "ERROR" server.log | tail -20
   ```

5. **Enable debug mode** (if needed)
   ```bash
   echo "DEBUG=true" >> .env
   npm start
   ```

## Log Rotation

For production, consider using a log rotation tool:

```bash
# Using PM2
pm2 start server.js --log server.log --error error.log

# Using systemd
# Create /etc/systemd/system/remote-agent.service
# Add log rotation in /etc/logrotate.d/remote-agent
```

## Performance Monitoring

Key metrics to watch in logs:

- **Connection counts:** Number of WEBSOCKET connected/disconnected
- **Agent execution time:** Time between agent_started and agent_complete
- **Error rate:** Frequency of ERROR logs
- **Database reconnections:** How often DATABASE reconnected appears

## Summary

With enhanced logging, you can now:
- ✅ Track AI agent lifecycle
- ✅ Debug WebSocket issues
- ✅ Monitor file system changes
- ✅ Identify crashes immediately
- ✅ Auto-refresh file tree when files change
- ✅ See real-time WS events in browser console

All errors now include full stack traces and context for easier debugging!
