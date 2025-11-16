#!/usr/bin/env node

/**
 * Smoke Test for Remote Mobile Agent Backend
 * 
 * Tests all critical backend features:
 * - History service (bootstrap, atomic writes, gap healing, indexing)
 * - Snapshot service (creation, listing, cleanup)
 * - Task service (creation, parsing, status updates)
 * - Project creation with bootstrap
 * - Health API endpoints
 * - Agent integration
 * 
 * Run: node smoke-test.js
 */

const fs = require('fs').promises;
const path = require('path');
const assert = require('assert');

// Test configuration
const TEST_PROJECT_NAME = 'smoke-test-project';
const TEST_PROJECT_PATH = path.join(__dirname, 'data', TEST_PROJECT_NAME);
const COLORS = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m'
};

let testsRun = 0;
let testsPassed = 0;
let testsFailed = 0;

function log(color, prefix, message) {
  console.log(`${color}${prefix}${COLORS.reset} ${message}`);
}

function logTest(name) {
  console.log(`\n${COLORS.cyan}▶ Testing:${COLORS.reset} ${name}`);
}

function logPass(message) {
  testsPassed++;
  log(COLORS.green, '  ✓', message);
}

function logFail(message, error) {
  testsFailed++;
  log(COLORS.red, '  ✗', message);
  if (error) {
    console.error(`    ${COLORS.red}Error: ${error.message}${COLORS.reset}`);
    if (error.stack) {
      console.error(`    ${error.stack.split('\n').slice(1, 3).join('\n')}`);
    }
  }
}

function logInfo(message) {
  log(COLORS.blue, '  ℹ', message);
}

async function cleanup() {
  try {
    await fs.rm(TEST_PROJECT_PATH, { recursive: true, force: true });
    logInfo('Cleaned up test project');
  } catch (error) {
    // Ignore cleanup errors
  }
}

async function test(name, fn) {
  testsRun++;
  logTest(name);
  try {
    await fn();
    logPass('Test passed');
  } catch (error) {
    logFail('Test failed', error);
    throw error; // Re-throw to stop execution on critical failures
  }
}

// ============================================================================
// TEST SUITE
// ============================================================================

async function testHistoryService() {
  const HistoryService = require('./services/history');
  const historyService = new HistoryService(TEST_PROJECT_PATH);

  // Test 1: Bootstrap creates history directory and 0.md
  await test('History Service - Bootstrap', async () => {
    await historyService.bootstrap();
    
    const historyDir = path.join(TEST_PROJECT_PATH, 'history');
    const stats = await fs.stat(historyDir);
    assert(stats.isDirectory(), 'History directory should exist');
    
    const zeroMd = path.join(historyDir, '0.md');
    const zeroContent = await fs.readFile(zeroMd, 'utf-8');
    assert(zeroContent.includes('Entry 0'), '0.md should contain Entry 0');
    assert(zeroContent.includes('History-Version: 1'), '0.md should have version header');
    logInfo('Created history/0.md with proper format');
  });

  // Test 2: Index.json created and valid
  await test('History Service - Index Creation', async () => {
    const indexPath = path.join(TEST_PROJECT_PATH, 'history', 'index.json');
    const indexContent = await fs.readFile(indexPath, 'utf-8');
    const index = JSON.parse(indexContent);
    
    assert(index.last === 0, 'Index should show last entry as 0');
    assert(Array.isArray(index.entries), 'Index should have entries array');
    assert(index.entries.includes(0), 'Index should include entry 0');
    assert(index.checksum, 'Index should have checksum');
    assert(index.version === 1, 'Index should have version 1');
    logInfo(`Index: last=${index.last}, entries=[${index.entries}], checksum=${index.checksum.substring(0, 8)}...`);
  });

  // Test 3: Get next number
  await test('History Service - Next Number', async () => {
    const next = await historyService.getNextNumber();
    assert(next === 1, 'Next number should be 1');
    logInfo(`Next history entry will be: ${next}.md`);
  });

  // Test 4: Atomic write
  await test('History Service - Atomic Write', async () => {
    const content = `---
History-Version: 1
Timestamp: ${new Date().toISOString()}
Entry-Type: test
---

# Entry 1

Test entry created by smoke test.
`;
    await historyService.writeEntryAtomic(1, content);
    
    const entryPath = path.join(TEST_PROJECT_PATH, 'history', '1.md');
    const written = await fs.readFile(entryPath, 'utf-8');
    assert(written === content, 'Written content should match');
    
    // Check no tmp file left
    const files = await fs.readdir(path.join(TEST_PROJECT_PATH, 'history'));
    const tmpFiles = files.filter(f => f.startsWith('tmp-'));
    assert(tmpFiles.length === 0, 'No tmp files should remain');
    logInfo('Atomic write completed, no tmp files left');
  });

  // Test 5: Gap healing
  await test('History Service - Gap Healing', async () => {
    // Create entry 3, skipping 2 (creates gap)
    await historyService.writeEntryAtomic(3, '# Entry 3\nGap test');
    
    const gaps = await historyService.healGaps();
    assert(gaps.length === 1, 'Should find 1 gap');
    assert(gaps[0] === 2, 'Gap should be at entry 2');
    
    const gapFile = path.join(TEST_PROJECT_PATH, 'history', '2.md');
    const gapContent = await fs.readFile(gapFile, 'utf-8');
    assert(gapContent.includes('Entry 2'), 'Gap file should exist');
    assert(gapContent.includes('Auto-Generated Entry'), 'Gap file should be marked as auto-generated');
    logInfo(`Healed ${gaps.length} gap(s): ${gaps.join(', ')}`);
  });

  // Test 6: Get last entries
  await test('History Service - Get Last Entries', async () => {
    const entries = await historyService.getLastEntries(3);
    assert(entries.length === 3, 'Should return 3 entries');
    assert(entries[0].file === '1.md', 'First should be 1.md');
    assert(entries[2].file === '3.md', 'Last should be 3.md');
    logInfo(`Retrieved last ${entries.length} entries: ${entries.map(e => e.file).join(', ')}`);
  });

  // Test 7: Health check
  await test('History Service - Health Check', async () => {
    const health = await historyService.getHealth();
    assert(health.healthy === true, 'History should be healthy');
    assert(health.lastEntry === 3, 'Last entry should be 3');
    assert(health.gaps.length === 0, 'No gaps should remain');
    assert(health.indexValid === true, 'Index should be valid');
    logInfo(`Health: ${health.healthy ? 'HEALTHY' : 'UNHEALTHY'}, entries=${health.totalEntries}, gaps=${health.gaps.length}`);
  });

  // Test 8: Error entry generation
  await test('History Service - Error Entry', async () => {
    const errorContent = historyService.generateErrorContent(4, {
      code: 1,
      signal: 'SIGTERM',
      errorOutput: 'Test error output',
      cli: 'gemini',
      model: 'test-model',
      prompt: 'Test prompt'
    });
    
    assert(errorContent.includes('Entry-Type: error'), 'Should have error type');
    assert(errorContent.includes('Exit-Code: 1'), 'Should have exit code');
    assert(errorContent.includes('CLI: gemini'), 'Should have CLI info');
    assert(errorContent.includes('Test error output'), 'Should include error output');
    logInfo('Error entry format validated');
  });

  // Test 9: Temp file cleanup
  await test('History Service - Cleanup Temp Files', async () => {
    // Create a fake tmp file
    const tmpFile = path.join(TEST_PROJECT_PATH, 'history', 'tmp-999.md');
    await fs.writeFile(tmpFile, 'temp content');
    
    const cleaned = await historyService.cleanupTempFiles();
    assert(cleaned === 1, 'Should clean 1 temp file');
    
    const exists = await fs.access(tmpFile).then(() => true).catch(() => false);
    assert(!exists, 'Temp file should be deleted');
    logInfo(`Cleaned up ${cleaned} temp file(s)`);
  });
}

async function testSnapshotService() {
  const SnapshotService = require('./services/snapshots');
  const snapshotService = new SnapshotService(TEST_PROJECT_PATH);

  // Create some test files in project
  await fs.mkdir(path.join(TEST_PROJECT_PATH, 'src'), { recursive: true });
  await fs.writeFile(path.join(TEST_PROJECT_PATH, 'src', 'index.js'), 'console.log("test");');
  await fs.writeFile(path.join(TEST_PROJECT_PATH, 'README.md'), '# Test Project');

  // Test 1: Create snapshot
  await test('Snapshot Service - Create Snapshot', async () => {
    const result = await snapshotService.createSnapshot('test');
    
    assert(result.snapshot, 'Should return snapshot data');
    assert(result.snapshot.reason === 'test', 'Should have correct reason');
    assert(result.snapshot.tree, 'Should have file tree');
    assert(result.snapshot.stats, 'Should have stats');
    assert(result.snapshot.stats.totalFiles >= 2, 'Should count test files');
    logInfo(`Created snapshot: ${result.snapshot.stats.totalFiles} files, ${result.snapshot.stats.totalDirs} dirs`);
  });

  // Test 2: List snapshots
  await test('Snapshot Service - List Snapshots', async () => {
    const snapshots = await snapshotService.listSnapshots();
    assert(snapshots.length === 1, 'Should have 1 snapshot');
    assert(snapshots[0].reason === 'test', 'Snapshot should have correct reason');
    logInfo(`Found ${snapshots.length} snapshot(s)`);
  });

  // Test 3: Should take snapshot logic
  await test('Snapshot Service - Should Take Snapshot', async () => {
    // Just created one, shouldn't need another with low changes
    const shouldTake = await snapshotService.shouldTakeSnapshot(5);
    assert(shouldTake === false, 'Should not need snapshot with low changes');
    
    // But should with high changes
    const shouldTakeHigh = await snapshotService.shouldTakeSnapshot(20);
    assert(shouldTakeHigh === true, 'Should need snapshot with high changes');
    logInfo('Snapshot trigger logic working correctly');
  });

  // Test 4: Multiple snapshots and cleanup
  await test('Snapshot Service - Cleanup Old Snapshots', async () => {
    // Create multiple snapshots
    for (let i = 0; i < 12; i++) {
      await snapshotService.createSnapshot(`test-${i}`);
      await new Promise(resolve => setTimeout(resolve, 10)); // Small delay for unique timestamps
    }
    
    const snapshots = await snapshotService.listSnapshots();
    assert(snapshots.length === 10, 'Should keep only 10 snapshots after cleanup');
    logInfo(`Auto-cleanup kept ${snapshots.length} most recent snapshots`);
  });
}

async function testTaskService() {
  const TaskService = require('./services/tasks');
  const taskService = new TaskService(TEST_PROJECT_PATH);

  // Test 1: Initialize tasks
  await test('Task Service - Initialize', async () => {
    await taskService.init();
    
    const tasksPath = path.join(TEST_PROJECT_PATH, 'tasks.json');
    const exists = await fs.access(tasksPath).then(() => true).catch(() => false);
    assert(exists, 'tasks.json should be created');
    
    const tasks = await taskService.loadTasks();
    assert(tasks.version === 1, 'Tasks should have version 1');
    assert(Array.isArray(tasks.nodes), 'Tasks should have nodes array');
    logInfo('Tasks initialized successfully');
  });

  // Test 2: Add task
  await test('Task Service - Add Task', async () => {
    const task = await taskService.addTask('Implement feature X', 1);
    
    assert(task.id, 'Task should have ID');
    assert(task.title === 'Implement feature X', 'Task should have correct title');
    assert(task.status === 'todo', 'Task should be todo by default');
    assert(task.fromHistory === 1, 'Task should be linked to history entry');
    logInfo(`Created task: ${task.id} - "${task.title}"`);
  });

  // Test 3: Update task status
  await test('Task Service - Update Status', async () => {
    const tasks = await taskService.getTasks();
    const taskId = tasks[0].id;
    
    const updated = await taskService.updateTaskStatus(taskId, 'doing');
    assert(updated.status === 'doing', 'Status should be updated to doing');
    
    const updated2 = await taskService.updateTaskStatus(taskId, 'done');
    assert(updated2.status === 'done', 'Status should be updated to done');
    logInfo(`Updated task status: todo → doing → done`);
  });

  // Test 4: Parse next steps from history
  await test('Task Service - Parse Next Steps', async () => {
    const historyContent = `
# Entry 5

## Summary
Did something cool

## Next Steps
- Add authentication
- Create API endpoints
- Write tests
- Deploy to production
`;
    
    const tasks = await taskService.parseNextStepsFromHistory(historyContent);
    assert(tasks.length === 4, 'Should parse 4 tasks');
    assert(tasks[0] === 'Add authentication', 'First task should match');
    assert(tasks[3] === 'Deploy to production', 'Last task should match');
    logInfo(`Parsed ${tasks.length} tasks from history`);
  });

  // Test 5: Sync from history
  await test('Task Service - Sync From History', async () => {
    const historyContent = `
## Next Steps
- Refactor codebase
- Update documentation
`;
    
    const added = await taskService.syncFromHistory(2, historyContent);
    assert(added === 2, 'Should add 2 tasks');
    
    const allTasks = await taskService.getTasks();
    assert(allTasks.length >= 3, 'Should have at least 3 tasks total');
    logInfo(`Synced ${added} tasks from history entry 2`);
  });

  // Test 6: Get tasks by status
  await test('Task Service - Filter By Status', async () => {
    const doneTasks = await taskService.getTasks('done');
    const todoTasks = await taskService.getTasks('todo');
    
    assert(doneTasks.length >= 1, 'Should have done tasks');
    assert(todoTasks.length >= 2, 'Should have todo tasks');
    logInfo(`Tasks by status: done=${doneTasks.length}, todo=${todoTasks.length}`);
  });

  // Test 7: Get next task
  await test('Task Service - Get Next Task', async () => {
    const nextTask = await taskService.getNextTask();
    assert(nextTask !== null, 'Should have a next task');
    assert(nextTask.status === 'todo', 'Next task should be todo');
    logInfo(`Next task to work on: "${nextTask.title}"`);
  });
}

async function testAIAgentIntegration() {
  const AIAgent = require('./aiAgent');
  const agent = new AIAgent(TEST_PROJECT_PATH, path.join(TEST_PROJECT_PATH, 'history'));

  // Test 1: Agent has services initialized
  await test('AI Agent - Services Initialized', async () => {
    assert(agent.historyService, 'Should have history service');
    assert(agent.snapshotService, 'Should have snapshot service');
    assert(agent.taskService, 'Should have task service');
    logInfo('All services initialized in agent');
  });

  // Test 2: Get health from agent
  await test('AI Agent - Get Health', async () => {
    const health = await agent.getHealth();
    assert(health.healthy !== undefined, 'Should return health status');
    assert(health.lastEntry >= 0, 'Should have last entry info');
    logInfo(`Agent health: ${health.healthy ? 'HEALTHY' : 'UNHEALTHY'}`);
  });

  // Test 3: List snapshots from agent
  await test('AI Agent - List Snapshots', async () => {
    const snapshots = await agent.listSnapshots();
    assert(Array.isArray(snapshots), 'Should return array of snapshots');
    assert(snapshots.length >= 10, 'Should have snapshots from earlier tests');
    logInfo(`Agent found ${snapshots.length} snapshot(s)`);
  });

  // Test 4: Get tasks from agent
  await test('AI Agent - Get Tasks', async () => {
    const tasks = await agent.getTasks();
    assert(Array.isArray(tasks), 'Should return array of tasks');
    assert(tasks.length >= 3, 'Should have tasks from earlier tests');
    logInfo(`Agent found ${tasks.length} task(s)`);
  });

  // Test 5: Create manual snapshot
  await test('AI Agent - Create Manual Snapshot', async () => {
    const result = await agent.createManualSnapshot();
    assert(result.snapshot, 'Should create snapshot');
    assert(result.snapshot.reason === 'manual', 'Should be manual snapshot');
    logInfo('Manual snapshot created successfully');
  });

  // Test 6: Cleanup temp files
  await test('AI Agent - Cleanup Temp Files', async () => {
    const cleaned = await agent.cleanupTempFiles();
    assert(cleaned >= 0, 'Should return number of cleaned files');
    logInfo(`Cleaned ${cleaned} temp file(s) via agent`);
  });
}

async function testProjectCreation() {
  const HistoryService = require('./services/history');
  
  // Test project creation flow (simulating routes/projects.js)
  await test('Project Creation - Bootstrap Flow', async () => {
    const testProject2Path = path.join(__dirname, 'data', 'test-project-2');
    
    try {
      // Simulate project creation
      await fs.mkdir(testProject2Path, { recursive: true });
      
      const historyService = new HistoryService(testProject2Path);
      await historyService.bootstrap();
      
      // Verify bootstrap worked
      const zeroMd = path.join(testProject2Path, 'history', '0.md');
      const exists = await fs.access(zeroMd).then(() => true).catch(() => false);
      assert(exists, '0.md should be created on project creation');
      
      const health = await historyService.getHealth();
      assert(health.healthy, 'New project should be healthy');
      
      logInfo('Project creation bootstrap flow verified');
      
      // Cleanup
      await fs.rm(testProject2Path, { recursive: true, force: true });
    } catch (error) {
      // Cleanup on error
      await fs.rm(testProject2Path, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  });
}

async function testEndToEndFlow() {
  await test('End-to-End - Complete Flow', async () => {
    const HistoryService = require('./services/history');
    const SnapshotService = require('./services/snapshots');
    const TaskService = require('./services/tasks');
    
    const e2ePath = path.join(__dirname, 'data', 'e2e-test');
    
    try {
      // 1. Create project and bootstrap
      await fs.mkdir(e2ePath, { recursive: true });
      const historyService = new HistoryService(e2ePath);
      await historyService.bootstrap();
      logInfo('Step 1: Project created and bootstrapped');
      
      // 2. Run pre-work hook
      const preWork = await historyService.preWorkHook();
      assert(preWork.healthy, 'Pre-work should pass');
      logInfo('Step 2: Pre-work hook validated');
      
      // 3. Write a success entry
      const successContent = historyService.generateSuccessContent(1, {
        cli: 'gemini',
        model: 'test',
        prompt: 'Create a todo app',
        output: 'Created successfully\n\n## Next Steps\n- Add backend API\n- Add tests'
      });
      await historyService.writeEntryAtomic(1, successContent);
      logInfo('Step 3: Success entry written');
      
      // 4. Sync tasks from history
      const taskService = new TaskService(e2ePath);
      await taskService.init();
      const content = await fs.readFile(path.join(e2ePath, 'history', '1.md'), 'utf-8');
      const tasksAdded = await taskService.syncFromHistory(1, content);
      assert(tasksAdded === 2, 'Should extract 2 tasks');
      logInfo('Step 4: Tasks extracted from history');
      
      // 5. Create snapshot
      const snapshotService = new SnapshotService(e2ePath);
      await snapshotService.createSnapshot('e2e-test');
      logInfo('Step 5: Snapshot created');
      
      // 6. Verify health
      const health = await historyService.getHealth();
      assert(health.healthy, 'Project should be healthy');
      assert(health.lastEntry === 1, 'Should have 1 work entry');
      logInfo('Step 6: Health check passed');
      
      // 7. Update task status
      const tasks = await taskService.getTasks();
      await taskService.updateTaskStatus(tasks[0].id, 'done');
      const updated = await taskService.getTasks('done');
      assert(updated.length === 1, 'Should have 1 done task');
      logInfo('Step 7: Task status updated');
      
      logInfo('✅ End-to-end flow completed successfully!');
      
      // Cleanup
      await fs.rm(e2ePath, { recursive: true, force: true });
    } catch (error) {
      await fs.rm(e2ePath, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  });
}

// ============================================================================
// MAIN
// ============================================================================

async function main() {
  console.log('\n' + '='.repeat(80));
  console.log(`${COLORS.cyan}🧪 SMOKE TEST - Remote Mobile Agent Backend${COLORS.reset}`);
  console.log('='.repeat(80) + '\n');

  const startTime = Date.now();

  try {
    // Cleanup before starting
    await cleanup();

    // Run test suites
    console.log(`${COLORS.yellow}━━━ History Service Tests ━━━${COLORS.reset}`);
    await testHistoryService();

    console.log(`\n${COLORS.yellow}━━━ Snapshot Service Tests ━━━${COLORS.reset}`);
    await testSnapshotService();

    console.log(`\n${COLORS.yellow}━━━ Task Service Tests ━━━${COLORS.reset}`);
    await testTaskService();

    console.log(`\n${COLORS.yellow}━━━ AI Agent Integration Tests ━━━${COLORS.reset}`);
    await testAIAgentIntegration();

    console.log(`\n${COLORS.yellow}━━━ Project Creation Tests ━━━${COLORS.reset}`);
    await testProjectCreation();

    console.log(`\n${COLORS.yellow}━━━ End-to-End Tests ━━━${COLORS.reset}`);
    await testEndToEndFlow();

    // Cleanup after tests
    await cleanup();

    // Summary
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n' + '='.repeat(80));
    console.log(`${COLORS.green}✅ ALL TESTS PASSED!${COLORS.reset}`);
    console.log('='.repeat(80));
    console.log(`${COLORS.cyan}Tests run:${COLORS.reset}    ${testsRun}`);
    console.log(`${COLORS.green}Passed:${COLORS.reset}       ${testsPassed}`);
    console.log(`${COLORS.red}Failed:${COLORS.reset}       ${testsFailed}`);
    console.log(`${COLORS.blue}Duration:${COLORS.reset}     ${duration}s`);
    console.log('='.repeat(80) + '\n');

    process.exit(0);
  } catch (error) {
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    
    // Cleanup on failure
    await cleanup();

    console.log('\n' + '='.repeat(80));
    console.log(`${COLORS.red}❌ TESTS FAILED!${COLORS.reset}`);
    console.log('='.repeat(80));
    console.log(`${COLORS.cyan}Tests run:${COLORS.reset}    ${testsRun}`);
    console.log(`${COLORS.green}Passed:${COLORS.reset}       ${testsPassed}`);
    console.log(`${COLORS.red}Failed:${COLORS.reset}       ${testsFailed}`);
    console.log(`${COLORS.blue}Duration:${COLORS.reset}     ${duration}s`);
    console.log('='.repeat(80));
    console.log(`\n${COLORS.red}Error:${COLORS.reset} ${error.message}\n`);
    
    process.exit(1);
  }
}

// Run tests
if (require.main === module) {
  main();
}

module.exports = { test, cleanup };
