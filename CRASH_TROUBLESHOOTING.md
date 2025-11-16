# Crash Troubleshooting Guide

## If Server Still Crashes

The crash is happening after the AI agent starts. Here's how to diagnose:

### 1. Enable Maximum Logging

Edit `.env`:
```bash
DEBUG=true
NODE_ENV=development
```

### 2. Run with Full Error Output

```bash
cd poc
node server.js 2>&1 | tee crash-log.txt
```

This will:
- Show ALL errors (including hidden ones)
- Save everything to `crash-log.txt`
- Keep running even after crash

### 3. Watch for These Patterns

#### Pattern 1: WebSocket Closed During Output
```
[AI_AGENT] Agent started
[AI_AGENT] Error in onOutput callback: Cannot read property 'send' of undefined
```
**Fix:** Applied - safeSend function added

#### Pattern 2: Callback Throws Error
```
[AI_AGENT] Process closed
[AI_AGENT] Error in onComplete callback: ...
```
**Fix:** Applied - wrapped callbacks in try-catch

#### Pattern 3: Uncaught Exception
```
=== UNCAUGHT EXCEPTION ===
Error: ...
Stack: ...
```
**Fix:** Should now show full details

### 4. Test AI Agent Directly

```bash
cd poc
node test-agent.js
```

If this works but web app crashes, it's a WebSocket issue.

### 5. Test with Simple Prompt First

Try a very simple prompt:
```
Create a file named test.txt with hello world
```

If simple works but complex fails, it's a timeout or large output issue.

### 6. Check MongoDB Connection

```bash
# In another terminal
mongo
> use remote-mobile-agent
> db.sessions.find().count()
```

If connection drops during AI execution, that might cause crash.

### 7. Monitor System Resources

```bash
# Watch memory and CPU
watch -n 1 'ps aux | grep node'
```

If memory spikes or CPU maxes out, it's a resource issue.

## Common Causes & Solutions

### Cause 1: WebSocket Closed Mid-Stream
**Symptoms:** Crash after "Agent started"  
**Why:** Callbacks try to send to closed connection  
**Fixed:** safeSend function checks state

### Cause 2: Large Output Buffer
**Symptoms:** Crash during file creation  
**Why:** Too much data in memory  
**Solution:** Already streaming, but can add backpressure

### Cause 3: MongoDB Disconnection
**Symptoms:** Random crashes  
**Why:** Session middleware fails  
**Solution:** Connection retry logic added

### Cause 4: File Watcher Error
**Symptoms:** Crash when files created  
**Why:** Permission issues or missing directory  
**Solution:** Added try-catch in watcher setup

### Cause 5: Unhandled Promise Rejection
**Symptoms:** "app crashed" with no error  
**Why:** Async function throws  
**Solution:** Global unhandledRejection handler

## Enhanced Error Handlers Applied

1. ✅ Global uncaughtException - logs and continues
2. ✅ Global unhandledRejection - logs and continues  
3. ✅ WebSocket safeSend - checks state before send
4. ✅ Callback try-catch - onOutput and onComplete protected
5. ✅ executeCommand try-catch - full agent wrapping
6. ✅ File watcher try-catch - setup and events protected

## Manual Test

1. Start server with logging:
   ```bash
   node server.js 2>&1 | tee test.log
   ```

2. Open web app and try:
   ```
   Create a simple HTML file named index.html with hello world
   ```

3. Watch `test.log` in real-time:
   ```bash
   # In another terminal
   tail -f test.log
   ```

4. Look for:
   - `[AI_AGENT] Agent started` ✓
   - `[AI_AGENT] Process closed` ✓
   - `[AI_AGENT] Task completed` ✓
   - Any `[ERROR]` lines ✗

## If Still Crashing

The enhanced logging will now show:

```
=== UNCAUGHT EXCEPTION ===
Error: [exact error message]
Stack: [full stack trace]
=========================
```

Or:

```
=== UNHANDLED REJECTION ===
Reason: [exact reason]
Promise: [promise details]
===========================
```

Or:

```
[ERROR] [AI_AGENT] Error in onComplete callback: [exact error]
Stack: [full stack trace]
```

**Send this output** and we can fix the exact issue!

## Emergency Debug Mode

Add to server.js at the very top (after require('dotenv').config()):

```javascript
process.on('exit', (code) => {
  console.log('\n!!! PROCESS EXITING !!!');
  console.log('Exit code:', code);
  console.trace('Exit stack trace');
});
```

This will show you exactly when and why the process exits.

## Last Resort: Disable AI Agent

To test if it's the AI agent causing issues:

Edit server.js, in the chat handler:
```javascript
if (data.type === 'chat') {
  // Temporarily disable AI agent
  ws.send(JSON.stringify({
    type: 'agent_complete',
    projectId,
    code: 0,
    output: 'AI agent temporarily disabled for testing'
  }));
  return;
  
  // ... rest of code
}
```

If this prevents crash, the issue is definitely in the AI agent execution.
