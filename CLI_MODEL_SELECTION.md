# CLI and Model Selection + Chat Scrolling ✅

## Features Implemented

### 1. CLI Selector (Gemini/Copilot)
### 2. Model Selector (Auto/Specific Models)
### 3. Fixed Chat UI Vertical Scrolling

---

## 1. CLI Selector

### UI

**Location:** Chat input area  
**Options:**
- GitHub Copilot
- Gemini

**Default:** Copilot

**Persistence:** Choice saved to localStorage

### How It Works

```javascript
// Frontend
selectedCLI: 'copilot' | 'gemini'

// Sent with chat message
{
  type: 'chat',
  projectId: 'xxx',
  prompt: 'Create a file',
  cli: 'copilot',  // ← New!
  model: null
}

// Backend creates agent with preferred CLI
new AIAgent(projectPath, historyDir, 'copilot', null)

// Agent tries preferred CLI first, falls back if not found
```

---

## 2. Model Selector

### Options by CLI

**Copilot:**
- Auto only (Copilot handles model selection)

**Gemini:**
- Auto (default - Gemini chooses)
- Flash Exp (`gemini-2.0-flash-exp`)
- Exp 1206 (`gemini-exp-1206`)
- Flash Thinking (`gemini-2.0-flash-thinking-exp-1219`)

### Behavior

**Auto selected:**
- No `-m` flag sent to CLI
- CLI uses its default model

**Specific model selected:**
- `-m <model>` flag added to command
- Example: `gemini -p "prompt" -y -m gemini-2.0-flash-exp`

### Dynamic Model List

When CLI changes, model selector updates automatically:

```javascript
onCLIChange() {
  this.selectedModel = 'auto';  // Reset to auto
  // Available models computed based on selectedCLI
}

computed: {
  availableModels() {
    return this.modelsByCLI[this.selectedCLI];
  }
}
```

---

## 3. Chat UI Vertical Scrolling

### Problem Fixed

**Before:**
- Chat panel had `overflow-auto` without height constraint
- Scrolled entire viewport instead of just chat
- Poor UX on long outputs

**After:**
- Chat panel: `overflow-hidden` on container
- Chat messages: `overflow-y-auto` on message container
- Scrolls only the messages area ✅

### Implementation

```html
<!-- Chat Panel Container -->
<div class="bg-gray-800 flex flex-col overflow-hidden">
  <!-- Header (fixed) -->
  <div class="p-4 border-b">...</div>
  
  <!-- Messages (scrollable) -->
  <div class="flex-1 overflow-y-auto p-4" ref="chatContainer">
    <!-- Messages here -->
  </div>
  
  <!-- Input area (fixed) -->
  <div class="p-4 border-t">...</div>
</div>
```

**Key changes:**
- Added `overflow-hidden` to chat panel
- Changed `overflow-auto` to `overflow-y-auto` on messages container
- `flex-1` makes messages take available space

---

## Code Changes

### Frontend (public/app.js)

**1. Added CLI/Model state:**
```javascript
data() {
  return {
    selectedCLI: savedUIState.selectedCLI || 'copilot',
    selectedModel: savedUIState.selectedModel || 'auto',
    modelsByCLI: {
      copilot: [
        { value: 'auto', label: 'Auto' }
      ],
      gemini: [
        { value: 'auto', label: 'Auto' },
        { value: 'gemini-2.0-flash-exp', label: 'Flash Exp' },
        { value: 'gemini-exp-1206', label: 'Exp 1206' },
        { value: 'gemini-2.0-flash-thinking-exp-1219', label: 'Flash Thinking' }
      ]
    }
  }
}
```

**2. Computed property for available models:**
```javascript
computed: {
  availableModels() {
    return this.modelsByCLI[this.selectedCLI] || [];
  }
}
```

**3. CLI change handler:**
```javascript
onCLIChange() {
  this.selectedModel = 'auto';
  console.log('🔄 CLI changed to:', this.selectedCLI);
}
```

**4. Updated sendMessage:**
```javascript
sendMessage() {
  this.ws.send(JSON.stringify({
    type: 'chat',
    projectId: this.currentProject._id,
    prompt: message,
    cli: this.selectedCLI,          // ← New!
    model: this.selectedModel !== 'auto' ? this.selectedModel : null  // ← New!
  }));
}
```

**5. Updated localStorage:**
```javascript
saveUIState() {
  const state = {
    chatVisible: this.chatVisible,
    fsVisible: this.fsVisible,
    layoutMode: this.layoutMode,
    selectedCLI: this.selectedCLI,     // ← New!
    selectedModel: this.selectedModel   // ← New!
  };
  localStorage.setItem('uiState', JSON.stringify(state));
}
```

**6. Updated agent_started display:**
```javascript
if (data.type === 'agent_started') {
  const cliInfo = data.cli ? ` using ${data.cli}` : '';
  const modelInfo = data.model && data.model !== 'auto' ? ` (${data.model})` : '';
  this.chatMessages.push({ 
    type: 'system', 
    content: `🤖 Agent started${cliInfo}${modelInfo}...` 
  });
}
```

### Frontend (public/index.html)

**1. Added selectors:**
```html
<div class="p-4 border-t border-gray-700 space-y-3">
  <!-- CLI and Model Selectors -->
  <div class="flex gap-2">
    <!-- CLI Selector -->
    <div class="flex-1">
      <label class="block text-xs text-gray-400 mb-1">CLI</label>
      <select v-model="selectedCLI" @change="onCLIChange">
        <option value="copilot">GitHub Copilot</option>
        <option value="gemini">Gemini</option>
      </select>
    </div>
    
    <!-- Model Selector -->
    <div class="flex-1">
      <label class="block text-xs text-gray-400 mb-1">Model</label>
      <select v-model="selectedModel" :disabled="availableModels.length === 0">
        <option v-for="model in availableModels" :key="model.value" :value="model.value">
          {{ model.label }}
        </option>
      </select>
    </div>
  </div>
  
  <!-- Chat Input -->
  <form @submit.prevent="sendMessage">
    ...
  </form>
</div>
```

**2. Fixed scrolling:**
```html
<!-- Before -->
<div class="bg-gray-800 flex flex-col">
  <div class="flex-1 overflow-auto p-4">...</div>
</div>

<!-- After -->
<div class="bg-gray-800 flex flex-col overflow-hidden">
  <div class="flex-1 overflow-y-auto p-4">...</div>
</div>
```

### Backend (server.js)

**1. Extract CLI and model from request:**
```javascript
if (data.type === 'chat') {
  const { projectId, prompt, cli, model } = data;  // ← Extract new params
  
  logger.info('AI_AGENT', 'Chat request', { 
    userId, 
    projectId, 
    promptLength: prompt?.length,
    cli: cli || 'copilot',       // ← Log
    model: model || 'auto'       // ← Log
  });
```

**2. Pass to AIAgent:**
```javascript
if (!agents.has(projectId)) {
  agents.set(projectId, new AIAgent(
    projectPath, 
    historyDir, 
    cli,    // ← Pass CLI preference
    model   // ← Pass model choice
  ));
}
```

**3. Send model in agent_started:**
```javascript
safeSend({
  type: 'agent_started',
  projectId,
  historyNum: result.historyNum,
  cli: result.cli,
  model: result.model  // ← New!
});
```

### Backend (aiAgent.js)

**1. Accept CLI and model in constructor:**
```javascript
class AIAgent {
  constructor(projectPath, historyDir, preferredCLI = null, model = null) {
    this.projectPath = projectPath;
    this.historyDir = historyDir;
    this.isRunning = false;
    this.availableCLI = null;
    this.preferredCLI = preferredCLI;  // ← New!
    this.model = model;                 // ← New!
  }
```

**2. Try preferred CLI first:**
```javascript
async checkAvailableCLI() {
  if (this.availableCLI) return this.availableCLI;

  // Try preferred CLI first
  if (this.preferredCLI) {
    try {
      const { stdout } = await execAsync(`which ${this.preferredCLI} ...`);
      if (stdout.trim()) {
        this.availableCLI = this.preferredCLI;
        this.cliPath = stdout.trim();
        return this.preferredCLI;
      }
    } catch (e) {
      console.log(`Preferred CLI ${this.preferredCLI} not found, falling back`);
    }
  }
  
  // Fall back to checking copilot, then gemini
  ...
}
```

**3. Add model flag for Gemini:**
```javascript
if (cli === 'gemini') {
  command = cliPath;
  args = ['-p', enrichedPrompt, '-y'];
  
  // Add model flag if specified
  if (this.model && this.model !== 'auto') {
    args.push('-m', this.model);
    onOutput({ 
      type: 'stdout', 
      data: `🤖 Using Gemini with model ${this.model}...\n\n` 
    });
  }
}
```

**4. Return model in result:**
```javascript
return { 
  success: true, 
  historyNum, 
  cli,
  model: this.model || 'auto'  // ← New!
};
```

---

## Usage Examples

### Example 1: Copilot + Auto (Default)

**User selects:**
- CLI: GitHub Copilot
- Model: Auto (only option)

**Command executed:**
```bash
copilot -p "Create a todo app" --allow-all-tools --add-dir /path/to/project
```

**System message:**
```
🤖 Agent started using copilot...
```

### Example 2: Gemini + Auto

**User selects:**
- CLI: Gemini
- Model: Auto

**Command executed:**
```bash
gemini -p "Create a todo app" -y
```

**System message:**
```
🤖 Agent started using gemini...
```

### Example 3: Gemini + Specific Model

**User selects:**
- CLI: Gemini
- Model: Flash Exp

**Command executed:**
```bash
gemini -p "Create a todo app" -y -m gemini-2.0-flash-exp
```

**System message:**
```
🤖 Agent started using gemini (gemini-2.0-flash-exp)...
```

### Example 4: CLI Not Installed

**User selects:**
- CLI: Gemini (but not installed)

**Behavior:**
- Agent checks for gemini → not found
- Falls back to copilot → found
- Uses copilot instead

**System message:**
```
🤖 Agent started using copilot...
```

---

## UI/UX Details

### CLI Selector

**Label:** "CLI"  
**Width:** 50% of input area  
**Persisted:** Yes (localStorage)  
**Options:**
- GitHub Copilot
- Gemini

### Model Selector

**Label:** "Model"  
**Width:** 50% of input area  
**Persisted:** Yes (localStorage)  
**Disabled when:** No models available (shouldn't happen)  
**Options (dynamic):**
- Copilot: Auto only
- Gemini: Auto, Flash Exp, Exp 1206, Flash Thinking

### Behavior on CLI Change

1. User selects different CLI
2. `onCLIChange()` triggered
3. Model resets to "Auto"
4. Model dropdown updates with new options
5. Saved to localStorage

### Chat Scrolling

**Before:** Entire page scrolled  
**After:** Only chat messages scroll  

**Scroll behavior:**
- New message → auto-scroll to bottom
- User scrolls up → stays at position
- Next message → auto-scroll to bottom again

---

## State Persistence

All preferences saved to `localStorage` under key `uiState`:

```json
{
  "chatVisible": true,
  "fsVisible": true,
  "layoutMode": "50-50",
  "selectedCLI": "gemini",
  "selectedModel": "gemini-2.0-flash-exp"
}
```

**Persisted across:**
- Page refresh ✅
- Browser restart ✅
- Project changes ✅

**Not persisted across:**
- Different browsers ❌
- Different devices ❌
- Incognito mode ❌

---

## Console Logs

### Frontend

**CLI change:**
```
🔄 CLI changed to: gemini - Reset model to auto
💾 Saved CLI selection: gemini
💾 Saved model selection: auto
```

**Send message:**
```
📤 Sent message: {cli: 'gemini', model: 'gemini-2.0-flash-exp'}
```

**Agent started:**
```
📨 WS message: agent_started {type: 'agent_started', cli: 'gemini', model: 'gemini-2.0-flash-exp'}
```

### Backend

**Chat request:**
```
[AI_AGENT] Chat request {"userId":"xxx","projectId":"yyy","promptLength":25,"cli":"gemini","model":"gemini-2.0-flash-exp"}
```

**Agent creation:**
```
[AI_AGENT] Creating new agent instance {"projectId":"yyy"}
[AI_AGENT] Using preferred CLI: gemini at /usr/local/bin/gemini
```

**Agent started:**
```
[AI_AGENT] Agent started {"projectId":"yyy","historyNum":1,"cli":"gemini","model":"gemini-2.0-flash-exp"}
```

---

## Testing

### Test 1: Default (Copilot + Auto)

1. Open project
2. Check selectors: Copilot selected, Auto selected
3. Send message
4. Verify command uses copilot without model flag
5. Check system message: "using copilot"

### Test 2: Switch to Gemini

1. Change CLI to Gemini
2. Verify model reset to Auto
3. Check model dropdown has 4 options
4. Send message
5. Verify command uses gemini without -m flag
6. Check system message: "using gemini"

### Test 3: Gemini + Specific Model

1. Select CLI: Gemini
2. Select Model: Flash Exp
3. Send message
4. Verify command: `gemini -p "..." -y -m gemini-2.0-flash-exp`
5. Check system message: "using gemini (gemini-2.0-flash-exp)"

### Test 4: Persistence

1. Select Gemini + Flash Exp
2. Send a message
3. Refresh page
4. Verify selections still: Gemini + Flash Exp
5. Check localStorage has saved values

### Test 5: Chat Scrolling

1. Send message that generates lots of output
2. Verify only chat area scrolls (not whole page)
3. Scroll up in chat
4. Send another message
5. Verify auto-scrolls to bottom

---

## Future Enhancements

Could add:
- More Gemini models as they're released
- Custom model input field
- Per-project CLI/model preferences
- CLI/model history/favorites
- Temperature and other CLI options
- Max tokens slider
- Streaming control

---

## Summary

✅ **CLI selector** - Choose between Copilot and Gemini  
✅ **Model selector** - Choose specific Gemini model or Auto  
✅ **Dynamic options** - Model list updates based on CLI  
✅ **Smart defaults** - Auto for both, Copilot preferred  
✅ **Persistence** - Saved to localStorage  
✅ **Backend integration** - CLI/model passed through to agent  
✅ **Command building** - `-m` flag added for specific models  
✅ **System messages** - Show CLI and model in chat  
✅ **Chat scrolling** - Only messages scroll, not viewport  
✅ **Fallback logic** - Tries preferred CLI, falls back to available  

**Now users can choose their preferred AI and model, with proper vertical scrolling!** 🎉
