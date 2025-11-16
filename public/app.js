const { createApp } = Vue;

createApp({
  data() {
    // Load UI state from localStorage
    const savedUIState = this.loadUIState();

    return {
      isAuthenticated: false,
      loginForm: { email: "", password: "" },
      loginError: "",
      user: null,
      projects: [],
      currentProject: null,
      newProjectName: "",
      fileTree: [],
      fileSearchQuery: "",
      selectedFile: null,
      fileContent: "",
      chatMessages: [],
      chatInput: "",
      // Layout state - now using modes instead of binary expanded
      chatVisible: savedUIState.chatVisible,
      fsVisible: savedUIState.fsVisible,
      layoutMode: savedUIState.layoutMode, // 'chat-only', 'fs-only', '20-80', '50-50', '80-20'
      agentRunning: false,
      ws: null,
      // CLI and Model selection
      selectedCLI: savedUIState.selectedCLI || "copilot",
      selectedModel: savedUIState.selectedModel || "auto",
      modelsByCLI: {
        copilot: [{ value: "auto", label: "Auto" }],
        gemini: [
          { value: "auto", label: "Auto" },
          { value: "gemini-2.5-pro", label: "2.5 Pro" },
          { value: "gemini-2.5-flash", label: "2.5 Flash" },
          { value: "gemini-2.5-flash-lite", label: "2.5 Flash lite" },
        ],
        opencode: [{ value: "auto", label: "Auto (loading...)" }],
      },
      opencodeModels: [],
      modelSearchQuery: "",
      showModelDropdown: false,
    };
  },

  computed: {
    filteredFileTree() {
      if (!this.fileSearchQuery) {
        return this.fileTree;
      }

      const query = this.fileSearchQuery.toLowerCase();

      const filterTree = (items) => {
        return items.reduce((acc, item) => {
          if (item.type === "directory") {
            const filteredChildren = filterTree(item.children || []);
            const nameMatches = item.name.toLowerCase().includes(query);

            if (nameMatches || filteredChildren.length > 0) {
              acc.push({
                ...item,
                children: filteredChildren,
              });
            }
          } else {
            if (item.name.toLowerCase().includes(query)) {
              acc.push(item);
            }
          }
          return acc;
        }, []);
      };

      return filterTree(this.fileTree);
    },

    fsWidth() {
      if (!this.fsVisible) return "0";
      if (!this.chatVisible) return "100%";

      switch (this.layoutMode) {
        case "20-80":
          return "20%";
        case "50-50":
          return "50%";
        case "80-20":
          return "80%";
        default:
          return "50%";
      }
    },

    chatWidth() {
      if (!this.chatVisible) return "0";
      if (!this.fsVisible) return "100%";

      switch (this.layoutMode) {
        case "20-80":
          return "80%";
        case "50-50":
          return "50%";
        case "80-20":
          return "20%";
        default:
          return "50%";
      }
    },

    layoutModeLabel() {
      const labels = {
        "20-80": "FS 20% / Chat 80%",
        "50-50": "FS 50% / Chat 50%",
        "80-20": "FS 80% / Chat 20%",
      };
      return labels[this.layoutMode] || "50% / 50%";
    },

    availableModels() {
      if (this.selectedCLI === "opencode") {
        const models = [{ value: "auto", label: "Auto" }];
        if (this.opencodeModels.length > 0) {
          this.opencodeModels.forEach((model) => {
            models.push({ value: model, label: model });
          });
        }
        return models;
      }
      return this.modelsByCLI[this.selectedCLI] || [];
    },

    filteredModels() {
      if (!this.modelSearchQuery) {
        return this.availableModels;
      }
      const query = this.modelSearchQuery.toLowerCase();
      return this.availableModels.filter(
        (m) =>
          m.value.toLowerCase().includes(query) ||
          m.label.toLowerCase().includes(query),
      );
    },
  },

  watch: {
    // Watch UI state changes and save to localStorage
    chatVisible(newVal) {
      this.saveUIState();
      console.log("💾 Saved chat visibility:", newVal);
    },
    fsVisible(newVal) {
      this.saveUIState();
      console.log("💾 Saved FS visibility:", newVal);
    },
    layoutMode(newVal) {
      this.saveUIState();
      console.log("💾 Saved layout mode:", newVal);
    },
    selectedCLI(newVal) {
      this.saveUIState();
      console.log("💾 Saved CLI selection:", newVal);
    },
    selectedModel(newVal) {
      this.saveUIState();
      console.log("💾 Saved model selection:", newVal);
    },
  },

  async mounted() {
    console.log("🎨 UI State loaded from localStorage:", this.layoutMode);
    await this.checkAuth();
    await this.loadOpenCodeModels();

    // Close dropdown when clicking outside
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".model-dropdown-container")) {
        this.showModelDropdown = false;
      }
    });
  },

  methods: {
    loadUIState() {
      try {
        const saved = localStorage.getItem("uiState");
        if (saved) {
          const state = JSON.parse(saved);
          console.log("📂 Loaded UI state:", state);
          return {
            chatVisible:
              state.chatVisible !== undefined ? state.chatVisible : true,
            fsVisible: state.fsVisible !== undefined ? state.fsVisible : true,
            layoutMode: state.layoutMode || "50-50",
            selectedCLI: state.selectedCLI || "copilot",
            selectedModel: state.selectedModel || "auto",
          };
        }
      } catch (error) {
        console.error("❌ Error loading UI state:", error);
      }

      // Default state
      return {
        chatVisible: true,
        fsVisible: true,
        layoutMode: "50-50",
        selectedCLI: "copilot",
        selectedModel: "auto",
      };
    },

    saveUIState() {
      try {
        const state = {
          chatVisible: this.chatVisible,
          fsVisible: this.fsVisible,
          layoutMode: this.layoutMode,
          selectedCLI: this.selectedCLI,
          selectedModel: this.selectedModel,
        };
        localStorage.setItem("uiState", JSON.stringify(state));
      } catch (error) {
        console.error("❌ Error saving UI state:", error);
      }
    },

    cycleLayout() {
      const modes = ["20-80", "50-50", "80-20"];
      const currentIndex = modes.indexOf(this.layoutMode);
      const nextIndex = (currentIndex + 1) % modes.length;
      this.layoutMode = modes[nextIndex];
      console.log("🔄 Cycled to layout mode:", this.layoutMode);
    },

    setLayout(mode) {
      this.layoutMode = mode;
      console.log("🎨 Set layout mode:", mode);
    },

    onCLIChange() {
      // Reset model to auto when CLI changes
      this.selectedModel = "auto";
      console.log(
        "🔄 CLI changed to:",
        this.selectedCLI,
        "- Reset model to auto",
      );

      // Load opencode models if switching to opencode
      if (this.selectedCLI === "opencode" && this.opencodeModels.length === 0) {
        this.loadOpenCodeModels();
      }
    },

    async loadOpenCodeModels() {
      try {
        const res = await fetch("/api/agent/opencode-models");
        if (res.ok) {
          const data = await res.json();
          this.opencodeModels = data.models || [];
          console.log(
            "✅ Loaded OpenCode models:",
            this.opencodeModels.length,
            "models",
          );
        }
      } catch (error) {
        console.error("❌ Error loading OpenCode models:", error);
      }
    },

    toggleModelDropdown() {
      this.showModelDropdown = !this.showModelDropdown;
    },

    selectModel(model) {
      this.selectedModel = model.value;
      this.showModelDropdown = false;
      this.modelSearchQuery = "";
      console.log("✅ Selected model:", model.value);
    },

    async checkAuth() {
      try {
        const res = await fetch("/api/auth/me");
        if (res.ok) {
          this.user = await res.json();
          this.isAuthenticated = true;
          await this.loadProjects();
          this.initWebSocket();
        }
      } catch (error) {
        console.error("Auth check failed:", error);
      }
    },

    async login() {
      this.loginError = "";
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(this.loginForm),
        });

        if (res.ok) {
          const data = await res.json();
          this.user = data.user;
          this.isAuthenticated = true;
          await this.loadProjects();
          this.initWebSocket();
        } else {
          const error = await res.json();
          this.loginError = error.error || "Login failed";
        }
      } catch (error) {
        this.loginError = "Network error";
        console.error("Login error:", error);
      }
    },

    async logout() {
      await fetch("/api/auth/logout", { method: "POST" });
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
        const res = await fetch("/api/projects");
        if (res.ok) {
          this.projects = await res.json();
        }
      } catch (error) {
        console.error("Load projects error:", error);
      }
    },

    async createProject() {
      if (!this.newProjectName.trim()) return;

      try {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: this.newProjectName }),
        });

        if (res.ok) {
          this.newProjectName = "";
          await this.loadProjects();
        } else {
          const error = await res.json();
          alert(error.error || "Failed to create project");
        }
      } catch (error) {
        console.error("Create project error:", error);
        alert("Network error");
      }
    },

    async deleteProject(id) {
      if (!confirm("Are you sure you want to delete this project?")) return;

      try {
        const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
        if (res.ok) {
          await this.loadProjects();
        }
      } catch (error) {
        console.error("Delete project error:", error);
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
      this.chatInput = "";
    },

    async refreshFiles() {
      if (!this.currentProject) return;

      try {
        console.log(
          "🔄 Refreshing file tree for project:",
          this.currentProject._id,
        );
        const res = await fetch(`/api/files/${this.currentProject._id}/tree`);
        if (res.ok) {
          const tree = await res.json();
          console.log("📁 File tree loaded:", tree);
          console.log("📊 Tree structure:", JSON.stringify(tree, null, 2));
          this.fileTree = tree;
        } else {
          console.error(
            "❌ Failed to load file tree:",
            res.status,
            res.statusText,
          );
        }
      } catch (error) {
        console.error("❌ Refresh files error:", error);
      }
    },

    async selectFile(file) {
      console.log("🎯 File selected:", file);

      if (file.type !== "file") {
        console.log("⚠️ Selected item is not a file, type:", file.type);
        return;
      }

      try {
        console.log("📖 Loading file content:", file.path);
        const res = await fetch(
          `/api/files/${this.currentProject._id}/file?path=${encodeURIComponent(file.path)}`,
        );
        if (res.ok) {
          const data = await res.json();
          console.log(
            "✅ File loaded successfully, size:",
            data.content.length,
            "bytes",
          );
          this.selectedFile = file;
          this.fileContent = data.content;
        } else {
          console.error("❌ Failed to load file:", res.status, res.statusText);
        }
      } catch (error) {
        console.error("❌ Load file error:", error);
      }
    },

    async saveFile() {
      if (!this.selectedFile) return;

      try {
        const res = await fetch(`/api/files/${this.currentProject._id}/file`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            path: this.selectedFile.path,
            content: this.fileContent,
          }),
        });

        if (res.ok) {
          alert("File saved!");
          await this.refreshFiles();
        } else {
          alert("Failed to save file");
        }
      } catch (error) {
        console.error("Save file error:", error);
        alert("Network error");
      }
    },

    downloadFile() {
      if (!this.selectedFile || !this.fileContent) return;

      const blob = new Blob([this.fileContent], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = this.selectedFile.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    getFileIcon(filename) {
      const ext = filename.split(".").pop().toLowerCase();
      const icons = {
        js: "📜",
        json: "📋",
        md: "📝",
        txt: "📄",
        html: "🌐",
        css: "🎨",
        vue: "💚",
        ts: "🔷",
        jsx: "⚛️",
        tsx: "⚛️",
        py: "🐍",
        java: "☕",
        go: "🐹",
        rs: "🦀",
        sh: "🔧",
        yml: "⚙️",
        yaml: "⚙️",
        xml: "📰",
        svg: "🖼️",
        png: "🖼️",
        jpg: "🖼️",
        jpeg: "🖼️",
        gif: "🖼️",
        pdf: "📕",
        zip: "📦",
        gz: "📦",
        tar: "📦",
      };
      return icons[ext] || "📄";
    },

    toggleChat() {
      this.chatVisible = !this.chatVisible;
      console.log("🎨 Toggled chat visibility:", this.chatVisible);
    },

    toggleFS() {
      this.fsVisible = !this.fsVisible;
      console.log("🎨 Toggled FS visibility:", this.fsVisible);
    },

    initWebSocket() {
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      this.ws = new WebSocket(`${protocol}//${window.location.host}`);

      this.ws.onopen = () => {
        console.log("✅ WebSocket connected");
      };

      this.ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        console.log("📨 WS message:", data.type, data);

        if (data.type === "agent_started") {
          this.agentRunning = true;
          const cliInfo = data.cli ? ` using ${data.cli}` : "";
          const modelInfo =
            data.model && data.model !== "auto" ? ` (${data.model})` : "";
          this.chatMessages.push({
            type: "system",
            content: `🤖 Agent started${cliInfo}${modelInfo}...`,
          });
          this.scrollChatToBottom();
        } else if (data.type === "agent_output") {
          console.log("📤 Agent output received:", {
            outputType: data.outputType,
            dataLength: data.data?.length,
          });

          // Check if this is stdout or stderr
          if (data.data) {
            const outputType = data.outputType === "stderr" ? "error" : "agent";

            // Smart message grouping: append to last message if same type
            const lastMessage = this.chatMessages[this.chatMessages.length - 1];
            if (lastMessage && lastMessage.type === outputType) {
              // Append to existing message
              lastMessage.content += data.data;
              console.log("📝 Appended to existing message block");
            } else {
              // Create new message block
              this.chatMessages.push({
                type: outputType,
                content: data.data,
              });
              console.log("➕ Created new message block");
            }
            this.scrollChatToBottom();
          }
        } else if (data.type === "agent_complete") {
          this.agentRunning = false;
          const status = data.code === 0 ? "✅" : "⚠️";
          this.chatMessages.push({
            type: "system",
            content: data.message || `${status} Task completed (exit code: ${data.code})`,
          });
          this.scrollChatToBottom();

          // Refresh file tree after agent completes
          console.log("🔄 Auto-refreshing file tree...");
          this.refreshFiles();
        } else if (data.type === "agent_stopped") {
          this.agentRunning = false;
          this.chatMessages.push({
            type: "system",
            content: "🛑 Agent stopped",
          });
          this.scrollChatToBottom();
        } else if (data.type === "fs_updated") {
          console.log("📁 File system updated, refreshing...");
          // Auto-refresh when backend detects file changes
          if (
            this.currentProject &&
            data.projectId === this.currentProject._id
          ) {
            this.refreshFiles();
          }
        } else if (data.type === "error") {
          this.agentRunning = false;
          this.chatMessages.push({
            type: "error",
            content: `❌ Error: ${data.message}`,
          });
          this.scrollChatToBottom();
        } else if (data.type === "connected") {
          console.log("✅ WebSocket session established");
        }
      };

      this.ws.onerror = (error) => {
        console.error("❌ WebSocket error:", error);
      };

      this.ws.onclose = () => {
        console.log("🔌 WebSocket disconnected");
        // Attempt to reconnect after 3 seconds
        setTimeout(() => {
          if (this.isAuthenticated) {
            console.log("🔄 Attempting to reconnect WebSocket...");
            this.initWebSocket();
          }
        }, 3000);
      };
    },

    sendMessage() {
      if (!this.chatInput.trim() || this.agentRunning) return;

      const message = this.chatInput;
      this.chatMessages.push({ type: "user", content: message });
      this.scrollChatToBottom();

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: "chat",
            projectId: this.currentProject._id,
            prompt: message,
            cli: this.selectedCLI,
            model: this.selectedModel !== "auto" ? this.selectedModel : null,
          }),
        );
        console.log("📤 Sent message:", {
          cli: this.selectedCLI,
          model: this.selectedModel,
        });
      }

      this.chatInput = "";
    },

    scrollChatToBottom() {
      this.$nextTick(() => {
        const chatContainer = this.$refs.chatContainer;
        if (chatContainer) {
          chatContainer.scrollTop = chatContainer.scrollHeight;
          console.log("📜 Scrolled chat to bottom");
        }
      });
    },

    stopAgent() {
      if (!this.currentProject) return;
      
      console.log('🛑 Stopping agent...');
      
      this.ws.send(
        JSON.stringify({
          type: 'stop_agent',
          projectId: this.currentProject._id
        })
      );
    },

    compactHistory() {
      if (!this.currentProject || this.agentRunning) return;
      
      const confirmed = confirm(
        'Compact history will:\n' +
        '1. Summarize all history entries into one\n' +
        '2. Backup old entries to a timestamped folder\n' +
        '3. Use the currently selected CLI/model\n\n' +
        'This cannot be easily undone. Continue?'
      );
      
      if (!confirmed) return;
      
      console.log('📦 Compacting history...', {
        cli: this.selectedCLI,
        model: this.selectedModel
      });
      
      this.agentRunning = true;
      
      this.chatMessages.push({
        type: 'system',
        content: '📦 Compacting history... This may take a moment.'
      });
      
      this.ws.send(
        JSON.stringify({
          type: 'compact_history',
          projectId: this.currentProject._id,
          cli: this.selectedCLI,
          model: this.selectedModel !== 'auto' ? this.selectedModel : null
        })
      );
      
      this.scrollChatToBottom();
    },
  },

  components: {
    "file-tree-item": {
      name: "FileTreeItem", // Add name for recursive use
      props: ["item"],
      emits: ["select"],
      template: `
        <div>
          <div
            @click="handleClick"
            :class="[
              'px-3 py-2 hover:bg-gray-700 rounded cursor-pointer flex items-center gap-2 transition-colors',
              selectedItem && selectedItem.path === item.path ? 'bg-gray-600' : ''
            ]"
          >
            <span v-if="item.type === 'directory'" class="text-yellow-400">
              {{ expanded ? '📂' : '📁' }}
            </span>
            <span v-else class="text-blue-400">
              {{ getFileIcon(item.name) }}
            </span>
            <span class="flex-1">{{ item.name }}</span>
            <span v-if="item.type === 'directory' && item.children" class="text-xs text-gray-500">
              ({{ item.children.length }})
            </span>
            <span v-if="item.type === 'file'" class="text-xs text-gray-500">
              {{ formatSize(item.size) }}
            </span>
          </div>
          <div v-if="item.type === 'directory' && expanded && item.children" class="ml-4 border-l border-gray-700 pl-2">
            <FileTreeItem
              v-for="child in sortedChildren"
              :key="child.path"
              :item="child"
              @select="$emit('select', $event)"
            />
          </div>
        </div>
      `,
      data() {
        return {
          expanded: false,
          selectedItem: null,
        };
      },
      computed: {
        sortedChildren() {
          if (!this.item.children) return [];
          return [...this.item.children].sort((a, b) => {
            // Directories first
            if (a.type === "directory" && b.type !== "directory") return -1;
            if (a.type !== "directory" && b.type === "directory") return 1;
            // Then alphabetically
            return a.name.localeCompare(b.name);
          });
        },
      },
      methods: {
        handleClick() {
          console.log(
            "🖱️ Item clicked:",
            this.item.name,
            "Type:",
            this.item.type,
          );

          if (this.item.type === "directory") {
            this.expanded = !this.expanded;
            console.log(
              "📂 Folder",
              this.expanded ? "expanded" : "collapsed",
              ":",
              this.item.name,
            );
            console.log(
              "📊 Children count:",
              this.item.children ? this.item.children.length : 0,
            );

            if (this.item.children) {
              console.log(
                "📁 Children:",
                this.item.children.map(
                  (c) => `${c.type === "directory" ? "📁" : "📄"} ${c.name}`,
                ),
              );
            } else {
              console.warn(
                "⚠️ No children array found for directory:",
                this.item.name,
              );
            }
          } else {
            console.log("📄 File selected, emitting select event");
            this.selectedItem = this.item;
            this.$emit("select", this.item);
          }
        },
        getFileIcon(filename) {
          const ext = filename.split(".").pop().toLowerCase();
          const icons = {
            js: "📜",
            json: "📋",
            md: "📝",
            txt: "📄",
            html: "🌐",
            css: "🎨",
            vue: "💚",
            ts: "🔷",
            jsx: "⚛️",
            tsx: "⚛️",
            py: "🐍",
            java: "☕",
            go: "🐹",
            rs: "🦀",
            sh: "🔧",
            yml: "⚙️",
            yaml: "⚙️",
            xml: "📰",
            svg: "🖼️",
            png: "🖼️",
            jpg: "🖼️",
            jpeg: "🖼️",
            gif: "🖼️",
            pdf: "📕",
            zip: "📦",
            gz: "📦",
            tar: "📦",
          };
          return icons[ext] || "📄";
        },
        formatSize(bytes) {
          if (!bytes) return "";
          if (bytes < 1024) return bytes + "B";
          if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + "KB";
          return (bytes / (1024 * 1024)).toFixed(1) + "MB";
        },
      },
    },
  },
}).mount("#app");
