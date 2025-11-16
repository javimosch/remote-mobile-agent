# File Tree Debug Guide 🔍

## Enhanced Logging Added

### Frontend Logs (Browser Console)

When you refresh files:
```
🔄 Refreshing file tree for project: [id]
📁 File tree loaded: [array]
📊 Tree structure: [JSON]
```

When you click a folder:
```
🖱️ Item clicked: [name] Type: directory
📂 Folder expanded/collapsed: [name]
📊 Children count: [number]
📁 Children: [list]
```

When you click a file:
```
🖱️ Item clicked: [name] Type: file
📄 File selected, emitting select event
🎯 File selected: [file object]
📖 Loading file content: [path]
✅ File loaded successfully, size: [bytes] bytes
```

### Backend Logs (Terminal)

When loading tree:
```
[FILES] Getting tree for project: [id]
[FILES] Project path: [path]
[FILES] Reading directory: [path], found [n] entries
[FILES] Directory: [name], children: [n]
[FILES] File: [name], size: [bytes] bytes
[FILES] Tree built, root items: [n]
[FILES] Sending tree: [JSON]
```

## How to Debug

### Step 1: Open Browser Console

Press F12 or Right-click → Inspect → Console tab

### Step 2: Refresh File Tree

Click the 🔄 Refresh button

**Look for:**
```
🔄 Refreshing file tree for project: ...
📁 File tree loaded: (3) [...]
📊 Tree structure: 
[
  {
    "name": "history",
    "path": "history",
    "type": "directory",
    "children": [...]
  },
  ...
]
```

**Check:**
- ✅ Are directories showing `children` array?
- ✅ Are files showing `type: "file"`?
- ✅ Are there any errors in red?

### Step 3: Click a Folder

Click on a folder (e.g., "history")

**Look for:**
```
🖱️ Item clicked: history Type: directory
📂 Folder expanded: history
📊 Children count: 1
📁 Children: ['📝 1.md']
```

**Check:**
- ✅ Does it show "Folder expanded"?
- ✅ Does children count match what you expect?
- ✅ Are children listed?

### Step 4: Check for Issues

#### Issue 1: Children array is empty
```
📊 Children count: 0
```

**Solution:** Backend didn't load children. Check terminal logs.

#### Issue 2: No children property
```
⚠️ No children array found for directory: [name]
```

**Solution:** Backend response doesn't have children. Check API response.

#### Issue 3: Nothing happens on click
No logs appear in console.

**Solution:** JavaScript error. Check for red error messages above.

## Common Problems & Solutions

### Problem 1: Folder expands but shows nothing

**Symptoms:**
- Icon changes from 📁 to 📂
- No files appear below

**Debug:**
```javascript
// In console, after clicking folder:
console.log('fileTree:', app.fileTree);
```

**Possible causes:**
1. Children array is empty `[]`
2. Children are there but not rendering
3. CSS hiding the children

**Solution:**
Check the tree structure in console. If children exist, it's a rendering issue.

### Problem 2: Can't click folders at all

**Symptoms:**
- Clicking does nothing
- No logs appear

**Debug:**
Check browser console for errors.

**Possible causes:**
1. Vue component not mounted
2. JavaScript error breaking code
3. Event handler not attached

**Solution:**
Refresh the page and check for startup errors.

### Problem 3: Backend not returning children

**Symptoms:**
```
[FILES] Directory: history, children: 0
```
But you know there are files inside.

**Debug:**
```bash
# Check directory manually
ls -la poc/data/your-project-name/history/
```

**Possible causes:**
1. Directory permissions
2. Empty directory
3. Read error

**Solution:**
Check file permissions and directory contents.

## Manual Testing

### Test 1: Verify Tree Structure

In browser console:
```javascript
// Get the Vue app instance
const app = document.querySelector('#app').__vueParentComponent.ctx;

// Check file tree
console.log('File tree:', app.fileTree);

// Check specific folder
const historyFolder = app.fileTree.find(i => i.name === 'history');
console.log('History folder:', historyFolder);
console.log('History children:', historyFolder.children);
```

### Test 2: Verify Component State

After clicking a folder, in console:
```javascript
// This shows all file-tree-item components
document.querySelectorAll('[data-v-app]');
```

### Test 3: Force Expand

If clicking doesn't work, force it:
```javascript
// In console
const app = document.querySelector('#app').__vueParentComponent.ctx;
app.fileTree[0].expanded = true;
```

## Expected Console Output

### On Page Load
```
✅ WebSocket connected
✅ WebSocket session established
```

### On Project Open
```
📁 Opening project: [name]
🔄 Refreshing file tree for project: [id]
📁 File tree loaded: (3) [...]
📊 Tree structure: [JSON with all folders and files]
```

### On Folder Click
```
🖱️ Item clicked: history Type: directory
📂 Folder expanded: history
📊 Children count: 1
📁 Children: ['📝 1.md']
```

### On File Click
```
🖱️ Item clicked: 1.md Type: file
📄 File selected, emitting select event
🎯 File selected: {name: '1.md', type: 'file', ...}
📖 Loading file content: history/1.md
✅ File loaded successfully, size: 1234 bytes
```

## What to Share for Help

If folder expand still doesn't work, share these console outputs:

1. **After clicking Refresh:**
```
📊 Tree structure: [copy the JSON]
```

2. **After clicking folder:**
```
🖱️ Item clicked: ...
📂 Folder ...
📊 Children count: ...
📁 Children: [...]
```

3. **Terminal logs:**
```
[FILES] Getting tree for project: ...
[FILES] Directory: ..., children: ...
```

4. **Any errors in red**

With these logs, I can see exactly what's happening!

## Quick Fix Commands

### Clear and reload everything
```javascript
// In browser console
location.reload();
```

### Force refresh file tree
```javascript
const app = document.querySelector('#app').__vueParentComponent.ctx;
app.refreshFiles();
```

### Check Vue is working
```javascript
console.log('Vue version:', Vue.version);
console.log('App mounted:', !!document.querySelector('#app').__vueParentComponent);
```

---

**Now try clicking a folder and watch the console!** 🔍
