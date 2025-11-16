const { createApp } = Vue;

createApp({
  data() {
    return {
      isAuthenticated: false,
      loginForm: { email: '', password: '' },
      loginError: '',
      user: null,
      projects: [],
      currentProject: null,
      newProjectName: '',
      fileTree: [],
      selectedFile: null,
      fileContent: '',
      chatMessages: [],
      chatInput: '',
      chatVisible: true,
      fsVisible: true,
      chatExpanded: false,
      fsExpanded: false,
      agentRunning: false,
      ws: null
    };
  },
  
  async mounted() {
    await this.checkAuth();
  },

  methods: {
    async checkAuth() {
      try {
        const res = await fetch('/api/auth/me');
        if (res.ok) {
          this.user = await res.json();
          this.isAuthenticated = true;
          await this.loadProjects();
          this.initWebSocket();
        }
      } catch (error) {
        console.error('Auth check failed:', error);
      }
    },

    async login() {
      this.loginError = '';
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(this.loginForm)
        });

        if (res.ok) {
          const data = await res.json();
          this.user = data.user;
          this.isAuthenticated = true;
          await this.loadProjects();
          this.initWebSocket();
        } else {
          const error = await res.json();
          this.loginError = error.error || 'Login failed';
        }
      } catch (error) {
        this.loginError = 'Network error';
        console.error('Login error:', error);
      }
    },

    async logout() {
      await fetch('/api/auth/logout', { method: 'POST' });
      if (this.ws) {
        this.ws.close();
      }
      this.isAuthenticated = false;
      this.user = null;
      this.projects = [];
      this.currentProject = null;
    },

    async loadProjects() {
      try {
        const res = await fetch('/api/projects');
        if (res.ok) {
          this.projects = await res.json();
        }
      } catch (error) {
        console.error('Load projects error:', error);
      }
    },

    async createProject() {
      if (!this.newProjectName.trim()) return;

      try {
        const res = await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: this.newProjectName })
        });

        if (res.ok) {
          this.newProjectName = '';
          await this.loadProjects();
        } else {
          const error = await res.json();
          alert(error.error || 'Failed to create project');
        }
      } catch (error) {
        console.error('Create project error:', error);
        alert('Network error');
      }
    },

    async deleteProject(id) {
      if (!confirm('Are you sure you want to delete this project?')) return;

      try {
        const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
        if (res.ok) {
          await this.loadProjects();
        }
      } catch (error) {
        console.error('Delete project error:', error);
      }
    },

    async openProject(project) {
      this.currentProject = project;
      await this.refreshFiles();
    },

    closeProject() {
      this.currentProject = null;
      this.fileTree = [];
      this.selectedFile = null;
      this.chatMessages = [];
      this.chatInput = '';
    },

    async refreshFiles() {
      if (!this.currentProject) return;

      try {
        const res = await fetch(`/api/files/${this.currentProject._id}/tree`);
        if (res.ok) {
          this.fileTree = await res.json();
        }
      } catch (error) {
        console.error('Refresh files error:', error);
      }
    },

    async selectFile(file) {
      if (file.type !== 'file') return;

      try {
        const res = await fetch(
          `/api/files/${this.currentProject._id}/file?path=${encodeURIComponent(file.path)}`
        );
        if (res.ok) {
          const data = await res.json();
          this.selectedFile = file;
          this.fileContent = data.content;
        }
      } catch (error) {
        console.error('Load file error:', error);
      }
    },

    async saveFile() {
      if (!this.selectedFile) return;

      try {
        const res = await fetch(`/api/files/${this.currentProject._id}/file`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: this.selectedFile.path,
            content: this.fileContent
          })
        });

        if (res.ok) {
          alert('File saved!');
          await this.refreshFiles();
        } else {
          alert('Failed to save file');
        }
      } catch (error) {
        console.error('Save file error:', error);
        alert('Network error');
      }
    },

    toggleChat() {
      this.chatVisible = !this.chatVisible;
      if (this.chatVisible && this.chatExpanded) {
        this.fsVisible = false;
      }
    },

    toggleFS() {
      this.fsVisible = !this.fsVisible;
      if (this.fsVisible && this.fsExpanded) {
        this.chatVisible = false;
      }
    },

    initWebSocket() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.ws = new WebSocket(`${protocol}//${window.location.host}`);

      this.ws.onopen = () => {
        console.log('✅ WebSocket connected');
      };

      this.ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log('📨 WS message:', data.type);
        
        if (data.type === 'agent_started') {
          this.agentRunning = true;
          const cliInfo = data.cli ? ` using ${data.cli}` : '';
          this.chatMessages.push({ 
            type: 'system', 
            content: `🤖 Agent started${cliInfo}...` 
          });
        } else if (data.type === 'agent_output') {
          const content = data.data;
          this.chatMessages.push({ type: 'agent', content });
          
          // Auto-scroll chat to bottom
          this.$nextTick(() => {
            const chatContainer = document.querySelector('.overflow-auto');
            if (chatContainer) {
              chatContainer.scrollTop = chatContainer.scrollHeight;
            }
          });
        } else if (data.type === 'agent_complete') {
          this.agentRunning = false;
          const status = data.code === 0 ? '✅' : '⚠️';
          this.chatMessages.push({ 
            type: 'system', 
            content: `${status} Task completed (exit code: ${data.code})` 
          });
          
          // Refresh file tree after agent completes
          console.log('🔄 Auto-refreshing file tree...');
          this.refreshFiles();
        } else if (data.type === 'fs_updated') {
          console.log('📁 File system updated, refreshing...');
          // Auto-refresh when backend detects file changes
          if (this.currentProject && data.projectId === this.currentProject._id) {
            this.refreshFiles();
          }
        } else if (data.type === 'error') {
          this.agentRunning = false;
          this.chatMessages.push({ 
            type: 'error', 
            content: `❌ Error: ${data.message}` 
          });
        } else if (data.type === 'connected') {
          console.log('✅ WebSocket session established');
        }
      };

      this.ws.onerror = (error) => {
        console.error('❌ WebSocket error:', error);
      };

      this.ws.onclose = () => {
        console.log('🔌 WebSocket disconnected');
        // Attempt to reconnect after 3 seconds
        setTimeout(() => {
          if (this.isAuthenticated) {
            console.log('🔄 Attempting to reconnect WebSocket...');
            this.initWebSocket();
          }
        }, 3000);
      };
    },

    sendMessage() {
      if (!this.chatInput.trim() || this.agentRunning) return;

      const message = this.chatInput;
      this.chatMessages.push({ type: 'user', content: message });

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({
          type: 'chat',
          projectId: this.currentProject._id,
          prompt: message
        }));
      }

      this.chatInput = '';
    }
  },

  components: {
    'file-tree-item': {
      props: ['item'],
      emits: ['select'],
      template: `
        <div>
          <div 
            @click="handleClick" 
            class="px-3 py-1 hover:bg-gray-700 rounded cursor-pointer flex items-center gap-2"
          >
            <span v-if="item.type === 'directory'">📁</span>
            <span v-else>📄</span>
            <span>{{ item.name }}</span>
          </div>
          <div v-if="item.type === 'directory' && expanded" class="ml-4">
            <file-tree-item 
              v-for="child in item.children" 
              :key="child.path" 
              :item="child"
              @select="$emit('select', $event)"
            />
          </div>
        </div>
      `,
      data() {
        return {
          expanded: false
        };
      },
      methods: {
        handleClick() {
          if (this.item.type === 'directory') {
            this.expanded = !this.expanded;
          } else {
            this.$emit('select', this.item);
          }
        }
      }
    }
  }
}).mount('#app');
