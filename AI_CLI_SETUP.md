# AI CLI Setup Guide

The POC requires an AI CLI tool to work. You have two options:

## Option 1: GitHub Copilot CLI (Recommended)

### Installation
```bash
npm install -g @githubnext/github-copilot-cli
```

### Authentication
```bash
copilot
```

This will:
1. Open a browser window
2. Ask you to authorize with GitHub
3. Return to terminal when done

### Verify Installation
```bash
copilot --version
# Should show version number

copilot -p "say hello"
# Should respond with a greeting
```

### Requirements
- Active GitHub Copilot subscription
- GitHub account

## Option 2: Google Gemini CLI

### Installation
```bash
npm install -g @google/generative-ai-cli
```

### Get API Key
1. Go to https://aistudio.google.com/app/apikey
2. Create new API key
3. Copy the key

### Authentication
```bash
gemini config set apiKey YOUR_API_KEY
```

### Verify Installation
```bash
gemini --version
# Should show version number

gemini -p "say hello"
# Should respond with a greeting
```

### Requirements
- Google account
- Gemini API key (free tier available)

## Which One to Choose?

**GitHub Copilot CLI:**
- ✅ Better at coding tasks
- ✅ Understands context better
- ✅ More reliable for file operations
- ❌ Requires paid subscription
- ❌ Needs GitHub account

**Google Gemini CLI:**
- ✅ Free tier available
- ✅ Fast responses
- ✅ Good at general tasks
- ⚠️ May need more guidance for code
- ⚠️ Less context awareness

**Recommendation:** Use Copilot CLI if you have a subscription, otherwise Gemini CLI works fine.

## Troubleshooting

### "command not found: copilot" or "command not found: gemini"

**Solution 1:** Check if npm global bin is in PATH
```bash
npm config get prefix
# The output should be in your PATH
```

**Solution 2:** Use npx instead
Edit `poc/aiAgent.js` and change the command to:
```javascript
command = 'npx';
args = ['@githubnext/github-copilot-cli', '-p', ...];
```

**Solution 3:** Reinstall with different permissions
```bash
# On Linux/Mac
sudo npm install -g @githubnext/github-copilot-cli

# Or use nvm (recommended)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
nvm install node
npm install -g @githubnext/github-copilot-cli
```

### "Not authenticated" or "Invalid credentials"

**For Copilot:**
```bash
# Re-authenticate
copilot auth logout
copilot
```

**For Gemini:**
```bash
# Re-set API key
gemini config set apiKey YOUR_NEW_API_KEY
```

### "Exit code 127" in the web app

This means the CLI command wasn't found. Steps:
1. Verify installation: `which copilot` or `which gemini`
2. If nothing shows, the CLI isn't installed properly
3. Follow installation steps above
4. **Restart the server** after installation

### CLI works in terminal but not in app

**Cause:** Server doesn't have updated PATH

**Solution:**
```bash
# Stop the server (Ctrl+C)
# Restart your terminal/shell
cd poc
npm start
```

### Permission denied errors

**On Linux/Mac:**
```bash
# Option 1: Use nvm (recommended)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
source ~/.bashrc  # or ~/.zshrc
nvm install node

# Option 2: Fix npm permissions
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.bashrc
source ~/.bashrc
```

## Testing Your Setup

After installation, test manually:

```bash
# Test 1: Version check
copilot --version  # or gemini --version

# Test 2: Simple prompt
copilot -p "Create a file called test.txt with 'Hello World'" --allow-all-tools

# Test 3: Check for created file
ls -la test.txt
cat test.txt

# Cleanup
rm test.txt
```

If all three tests pass, the POC will work!

## Manual Alternative (No AI CLI)

If you can't install an AI CLI, you can still use the POC manually:

1. Create projects in the web UI
2. Use the File System UI to create/edit files manually
3. Skip the AI chat feature

The file browser and editor will work without any AI CLI.

## Need Help?

1. Check the CLI's official documentation:
   - Copilot: https://github.com/github/gh-copilot
   - Gemini: https://ai.google.dev/

2. Verify your subscription/API key is valid

3. Try in a fresh terminal window

4. Check server logs for detailed error messages

## Quick Reference

| Task | Copilot CLI | Gemini CLI |
|------|-------------|------------|
| Install | `npm i -g @githubnext/github-copilot-cli` | `npm i -g @google/generative-ai-cli` |
| Auth | `copilot` | `gemini config set apiKey KEY` |
| Test | `copilot -p "hello"` | `gemini -p "hello"` |
| Version | `copilot --version` | `gemini --version` |
| Help | `copilot --help` | `gemini --help` |

---

Once installed and authenticated, restart the POC server and try again!
