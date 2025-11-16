# Remote Mobile Agent - POC

A proof-of-concept web application that enables coding small apps from a mobile device using AI agents.

## Features

- **Simple Authentication**: Email/password login (min 3 chars). First user automatically becomes admin.
- **Project Management**: Create, list, open, and delete projects
- **File System UI**: Browse, view, and edit project files
- **AI Agent Integration**: Chat interface that communicates with GitHub Copilot CLI in background
- **WebSocket Communication**: Real-time updates for chat and file system
- **Persistent Sessions**: MongoDB-based session management
- **Background Processing**: AI agent continues working even if you close the web app
- **History Tracking**: Each AI task is summarized in the project's history folder

## Tech Stack

- **Backend**: Node.js, Express
- **Database**: MongoDB with Mongoose
- **Session**: express-session with connect-mongo
- **WebSocket**: ws library
- **Frontend**: Vue 3 CDN, Tailwind CSS CDN (no build step)
- **AI**: GitHub Copilot CLI (installed locally)

## Prerequisites

1. **Node.js** (v16 or higher)
2. **MongoDB** (running locally or provide connection string)
3. **GitHub Copilot CLI** (authenticated)
   ```bash
   npm install -g @githubnext/github-copilot-cli
   copilot # Login and authenticate
   ```

## Installation

1. Navigate to the POC directory:
   ```bash
   cd poc
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   ```bash
   cp .env.example .env
   # Edit .env if needed (MongoDB URI, port, session secret)
   ```

4. Start MongoDB (if not already running):
   ```bash
   # On Linux/Mac
   mongod
   
   # Or use Docker
   docker run -d -p 27017:27017 mongo
   ```

5. Start the server:
   ```bash
   npm start
   ```

6. Open your browser:
   ```
   http://localhost:3000
   ```

## Usage

### First Time Setup

1. Open the web app
2. Enter any email and password (min 3 chars)
3. Click "Login" - this creates the first admin user

### Creating a Project

1. On the projects page, enter a project name
2. Click "Create"
3. The project folder is created at `./data/project-name/`

### Working with Files

1. Click "Open" on a project to enter the workspace
2. Click "Show Files" to see the file tree
3. Click on any file to view/edit it
4. Make changes and click "Save"
5. Use "Expand" to maximize the file panel

### Using the AI Agent

1. In the workspace, click "Show Chat"
2. Type an instruction like "Create a simple HTML page"
3. Click "Send"
4. The AI agent (Copilot CLI) will execute in the background
5. You'll see real-time output in the chat
6. Files created/modified by the agent will appear in the file tree
7. A summary is saved to `./data/project-name/history/N.md`

### Memory/History System

- Each AI task is numbered (1.md, 2.md, etc.) in the history folder
- The AI agent automatically reads the last 5 summaries for context
- This allows the agent to remember previous work

### Background Processing

- Once you send a prompt, the AI agent runs in the backend
- You can close the browser and the agent continues
- Reconnect later to see the results

## Project Structure

```
poc/
├── server.js              # Main Express + WebSocket server
├── aiAgent.js             # AI Agent wrapper for Copilot CLI
├── package.json           # Dependencies
├── .env                   # Environment variables
├── models/
│   ├── User.js           # User model
│   └── Project.js        # Project model
├── routes/
│   ├── auth.js           # Authentication routes
│   ├── projects.js       # Project CRUD routes
│   └── files.js          # File system routes
├── middleware/
│   └── auth.js           # Authentication middleware
├── public/
│   ├── index.html        # Main HTML with Vue 3
│   └── app.js            # Vue 3 application logic
└── data/                 # Project files (created at runtime)
    └── my-project/
        ├── history/      # AI agent task summaries
        └── ...           # Project files
```

## API Endpoints

### Authentication
- `POST /api/auth/login` - Login (creates first user if none exist)
- `POST /api/auth/logout` - Logout
- `GET /api/auth/me` - Get current user

### Projects
- `GET /api/projects` - List user's projects
- `POST /api/projects` - Create new project
- `GET /api/projects/:id` - Get project details
- `DELETE /api/projects/:id` - Delete project

### Files
- `GET /api/files/:projectId/tree` - Get file tree
- `GET /api/files/:projectId/file?path=...` - Read file
- `POST /api/files/:projectId/file` - Write file
- `DELETE /api/files/:projectId/file?path=...` - Delete file

### WebSocket Messages

**Client → Server:**
```json
{
  "type": "chat",
  "projectId": "...",
  "prompt": "Create a hello world app"
}
```

**Server → Client:**
```json
{
  "type": "agent_output",
  "projectId": "...",
  "data": "stdout/stderr content"
}
```

```json
{
  "type": "agent_complete",
  "projectId": "...",
  "code": 0,
  "output": "...",
  "historyPath": "..."
}
```

## Security Notes

⚠️ **This is a POC - NOT production ready!**

- Passwords are stored in plain text
- No rate limiting
- Basic session management
- File access validation is minimal
- AI agent has full system access

For production, implement:
- Password hashing (bcrypt)
- HTTPS/WSS
- Rate limiting
- CSRF protection
- Better file path validation
- Sandboxed AI agent execution
- User permissions
- Input sanitization

## Troubleshooting

**MongoDB connection error:**
- Ensure MongoDB is running
- Check MONGODB_URI in .env

**WebSocket connection fails:**
- Check if you're logged in (session required)
- Check browser console for errors

**AI agent doesn't respond / Exit code 127:**
This means no AI CLI is found. Install one:

Option 1 - GitHub Copilot CLI (recommended):
```bash
npm install -g @githubnext/github-copilot-cli
copilot  # authenticate with GitHub
```

Option 2 - Google Gemini CLI:
```bash
npm install -g @google/generative-ai-cli
gemini  # authenticate with API key
```

After installation:
1. Verify it works: `copilot --version` or `gemini --version`
2. Restart the server: `npm start`
3. Try your prompt again

**AI writes file named "No":**
- This happens when the CLI isn't authenticated properly
- Run `copilot` or `gemini` in terminal to authenticate
- Restart the server after authentication

**File operations fail:**
- Ensure `./data` directory exists and is writable
- Check file paths don't escape the project directory


## Future Enhancements

- Support for Gemini CLI as alternative AI agent
- File upload/download
- Code syntax highlighting
- Multiple concurrent AI tasks
- Collaborative editing
- Mobile-optimized UI
- Docker deployment
- Cloud MongoDB support
- GitHub integration

## License

MIT
