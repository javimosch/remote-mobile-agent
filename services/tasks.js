const fs = require('fs').promises;
const path = require('path');

class TaskService {
  constructor(projectPath) {
    this.projectPath = projectPath;
    this.tasksPath = path.join(projectPath, 'tasks.json');
  }

  async init() {
    try {
      await fs.access(this.tasksPath);
    } catch {
      const initialTasks = {
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        nodes: []
      };
      await this.saveTasks(initialTasks);
    }
  }

  async loadTasks() {
    try {
      const content = await fs.readFile(this.tasksPath, 'utf-8');
      return JSON.parse(content);
    } catch {
      await this.init();
      return await this.loadTasks();
    }
  }

  async saveTasks(tasks) {
    tasks.updatedAt = new Date().toISOString();
    const tmpPath = this.tasksPath + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(tasks, null, 2), 'utf-8');
    await fs.rename(tmpPath, this.tasksPath);
  }

  async addTask(title, fromHistoryEntry = null) {
    const tasks = await this.loadTasks();
    
    const task = {
      id: `t${Date.now()}`,
      title,
      status: 'todo',
      fromHistory: fromHistoryEntry,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    tasks.nodes.push(task);
    await this.saveTasks(tasks);

    return task;
  }

  async updateTaskStatus(taskId, status) {
    const tasks = await this.loadTasks();
    const task = tasks.nodes.find(t => t.id === taskId);
    
    if (task) {
      task.status = status;
      task.updatedAt = new Date().toISOString();
      await this.saveTasks(tasks);
      return task;
    }
    
    return null;
  }

  async getTasks(status = null) {
    const tasks = await this.loadTasks();
    
    if (status) {
      return tasks.nodes.filter(t => t.status === status);
    }
    
    return tasks.nodes;
  }

  async parseNextStepsFromHistory(historyContent) {
    const lines = historyContent.split('\n');
    const tasks = [];
    let inNextSteps = false;

    for (const line of lines) {
      if (line.toLowerCase().includes('## next steps')) {
        inNextSteps = true;
        continue;
      }
      
      if (inNextSteps) {
        if (line.startsWith('##')) {
          break;
        }
        
        if (line.trim().startsWith('-') || line.trim().startsWith('*')) {
          const taskTitle = line.trim().replace(/^[-*]\s*/, '');
          if (taskTitle.length > 3) {
            tasks.push(taskTitle);
          }
        }
      }
    }

    return tasks;
  }

  async syncFromHistory(historyEntry, historyContent) {
    const newTasks = await this.parseNextStepsFromHistory(historyContent);
    
    for (const taskTitle of newTasks) {
      await this.addTask(taskTitle, historyEntry);
    }

    return newTasks.length;
  }

  async getNextTask() {
    const todoTasks = await this.getTasks('todo');
    return todoTasks.length > 0 ? todoTasks[0] : null;
  }

  async clearCompletedTasks() {
    const tasks = await this.loadTasks();
    const beforeCount = tasks.nodes.length;
    tasks.nodes = tasks.nodes.filter(t => t.status !== 'done');
    await this.saveTasks(tasks);
    return beforeCount - tasks.nodes.length;
  }
}

module.exports = TaskService;
