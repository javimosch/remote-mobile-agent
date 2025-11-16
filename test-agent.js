#!/usr/bin/env node

// Quick test of the AI Agent
const AIAgent = require('./aiAgent');
const path = require('path');
const fs = require('fs');

async function test() {
  console.log('🧪 Testing AI Agent...\n');

  // Create temp test directory
  const testDir = path.join(__dirname, 'test-project');
  const historyDir = path.join(testDir, 'history');
  
  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }
  if (!fs.existsSync(historyDir)) {
    fs.mkdirSync(historyDir, { recursive: true });
  }

  const agent = new AIAgent(testDir, historyDir);

  // Check for CLI
  console.log('Checking for available AI CLI...');
  const cli = await agent.checkAvailableCLI();
  
  if (!cli) {
    console.error('❌ No AI CLI found!');
    console.log('\nPlease install one:');
    console.log('  npm install -g @githubnext/github-copilot-cli');
    console.log('  OR');
    console.log('  npm install -g @google/generative-ai-cli');
    process.exit(1);
  }

  console.log(`✅ Found: ${cli} at ${agent.cliPath}`);
  console.log('\n📝 Testing with simple prompt...\n');

  let output = '';
  let completed = false;

  const result = await agent.executeCommand(
    'Create a file named hello.txt with the text "Hello from AI!"',
    (data) => {
      output += data.data;
      process.stdout.write(data.data);
    },
    (result) => {
      completed = true;
      console.log('\n\n✅ Test completed!');
      console.log(`Exit code: ${result.code}`);
      
      // Check if file was created
      const helloFile = path.join(testDir, 'hello.txt');
      if (fs.existsSync(helloFile)) {
        const content = fs.readFileSync(helloFile, 'utf-8');
        console.log(`\n✅ File created successfully!`);
        console.log(`Content: "${content}"`);
      } else {
        console.log('\n⚠️  File was not created (but command ran)');
      }

      // Cleanup
      console.log('\n🧹 Cleaning up test directory...');
      fs.rmSync(testDir, { recursive: true, force: true });
      console.log('Done!');
    }
  );

  if (result.error) {
    console.error('❌ Error:', result.error);
    process.exit(1);
  }

  // Wait for completion
  while (!completed) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

test().catch(console.error);
