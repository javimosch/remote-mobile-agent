# Quick Start Guide

## Prerequisites Check

Before starting, verify you have:

```bash
# Check Node.js (need v16+)
node --version

# Check npm
npm --version

# Check if MongoDB is installed
mongod --version

# Check if Copilot CLI is installed and authenticated
copilot --version
```

## Step 1: Start MongoDB

Choose one option:

**Option A: Local MongoDB**
```bash
mongod
```

**Option B: Docker MongoDB**
```bash
docker run -d -p 27017:27017 --name mongo mongo
```

**Option C: MongoDB Atlas (Cloud)**
Edit `.env` and set:
```
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/remote-mobile-agent
```

## Step 2: Install Dependencies

```bash
cd poc
npm install
```

## Step 3: Configure Environment

The `.env` file is already created. Verify/edit if needed:
```bash
cat .env
```

Default values:
- PORT=3000
- MONGODB_URI=mongodb://localhost:27017/remote-mobile-agent
- SESSION_SECRET=dev-secret-key-12345

## Step 4: Start the Server

```bash
npm start
```

You should see:
```
Connected to MongoDB
Server running on http://localhost:3000
```

## Step 5: Open the App

Open your browser to:
```
http://localhost:3000
```

## Step 6: First Login

1. Enter any email (e.g., `admin@example.com`)
2. Enter any password (min 3 characters, e.g., `admin`)
3. Click "Login"

This creates the first admin user automatically!

## Step 7: Create Your First Project

1. Enter a project name (e.g., "My Todo App")
2. Click "Create"
3. Click "Open" on the project

## Step 8: Use the AI Agent

1. Click "Show Chat" if not visible
2. Type a prompt like:
   ```
   Create a simple HTML todo list with JavaScript
   ```
3. Click "Send"
4. Watch the AI agent work in real-time!
5. Click "Show Files" to see created files
6. Click on files to view/edit them

## Troubleshooting

### "ECONNREFUSED" Error
- MongoDB is not running. Start it with `mongod` or Docker.

### "Copilot command not found"
- Install Copilot CLI:
  ```bash
  npm install -g @githubnext/github-copilot-cli
  copilot  # Authenticate
  ```

### WebSocket Connection Failed
- Make sure you're logged in
- Check browser console for errors
- Verify server is running

### Port Already in Use
Edit `.env` and change PORT to another value (e.g., 3001).

## Testing the POC

Try these prompts with the AI agent:

1. **Create a simple app**
   ```
   Create a simple HTML page with a button that changes color when clicked
   ```

2. **Build something useful**
   ```
   Create a markdown note-taking app with save/load functionality
   ```

3. **Add features**
   ```
   Add dark mode toggle to the existing page
   ```

4. **Check history**
   - Look in `poc/data/your-project-name/history/`
   - Each task is summarized in numbered files (1.md, 2.md, etc.)

## Mobile Testing

To test on your mobile phone:

1. Find your computer's IP address:
   ```bash
   # On Linux/Mac
   ifconfig | grep inet
   
   # On Windows
   ipconfig
   ```

2. Edit `.env` and set `PORT=3000` (or any port)

3. On your mobile browser, visit:
   ```
   http://YOUR_IP:3000
   ```
   Example: `http://192.168.1.100:3000`

4. Login and use the app!

The UI is responsive and works on mobile devices.

## What to Try

1. **Create multiple projects** - Each gets its own isolated file system
2. **Edit files manually** - Use the file editor to make changes
3. **Let AI do the work** - Give it complex instructions
4. **Close the browser** - The AI agent continues in the background
5. **Check history** - See what the AI did in previous tasks

## Next Steps

- Read the full README.md for detailed documentation
- Check the API endpoints for custom integrations
- Explore the code to understand how it works
- Customize for your needs

## Stopping the Server

Press `Ctrl+C` in the terminal running the server.

To stop MongoDB Docker container:
```bash
docker stop mongo
```

Enjoy coding from your phone! 📱✨
