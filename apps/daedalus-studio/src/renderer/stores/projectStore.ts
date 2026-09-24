import { create } from 'zustand';

// Types
export interface Project {
  id: string;
  name: string;
  description: string;
  type: 'residential' | 'commercial' | 'industrial' | 'mixed-use' | 'other';
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
  updatedAt: string;
  files: ProjectFile[];
  agentRuns: AgentRun[];
  tags: string[];
}

export interface ProjectFile {
  id: string;
  name: string;
  path: string;
  type: string;
  size: number;
  uploadedAt: string;
}

export interface AgentRun {
  id: string;
  goal: string;
  status: 'planning' | 'executing' | 'validating' | 'completed' | 'failed';
  plan: any[];
  currentTask: number;
  observations: string[];
  result?: string;
  startedAt: string;
  completedAt?: string;
}

// Store interface
// Projects persisted by older builds may lack files/agentRuns/tags; normalize so
// no component ever crashes on a missing array.
function normalizeProject(raw: unknown): Project {
  const p = (raw || {}) as Partial<Project>;
  return {
    id: p.id || '',
    name: p.name || 'Untitled',
    description: p.description || '',
    type: p.type || 'other',
    status: p.status || 'active',
    createdAt: p.createdAt || new Date().toISOString(),
    updatedAt: p.updatedAt || new Date().toISOString(),
    files: Array.isArray(p.files) ? p.files : [],
    agentRuns: Array.isArray(p.agentRuns) ? p.agentRuns : [],
    tags: Array.isArray(p.tags) ? p.tags : [],
  };
}

interface ProjectState {
  projects: Project[];
  currentProject: Project | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  loadProjects: () => Promise<void>;
  createProject: (data: Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'files' | 'agentRuns'>) => Promise<Project>;
  selectProject: (id: string) => Promise<void>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  addFile: (projectId: string, file: Omit<ProjectFile, 'id' | 'uploadedAt'>) => Promise<void>;
  removeFile: (projectId: string, fileId: string) => Promise<void>;
  clearError: () => void;
}

// Create store
export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  currentProject: null,
  isLoading: false,
  error: null,

  loadProjects: async () => {
    set({ isLoading: true, error: null });
    try {
      const raw = (await window.electronAPI.listProjects()) as unknown as unknown[];
      set({ projects: raw.map(normalizeProject), isLoading: false });
    } catch (error) {
      set({ error: 'Failed to load projects', isLoading: false });
    }
  },

  createProject: async (data) => {
    set({ isLoading: true, error: null });
    try {
      const created = (await window.electronAPI.createProject(data)) as unknown as Record<string, unknown>;
      const newProject = normalizeProject(created);
      set((state) => ({
        projects: [...state.projects, newProject],
        isLoading: false,
      }));
      return newProject;
    } catch (error) {
      set({ error: 'Failed to create project', isLoading: false });
      throw error;
    }
  },

  selectProject: async (id) => {
    set({ isLoading: true, error: null });
    try {
      const project = (await window.electronAPI.getProject(id)) as unknown as Record<string, unknown> | null;
      set({ currentProject: project ? normalizeProject(project) : null, isLoading: false });
    } catch (error) {
      set({ error: 'Failed to load project', isLoading: false });
    }
  },

  updateProject: async (id, updates) => {
    set({ isLoading: true, error: null });
    try {
      const updated = (await window.electronAPI.updateProject(id, updates)) as unknown as Record<string, unknown> | null;
      const updatedProject = updated ? normalizeProject(updated) : null;
      set((state) => ({
        projects: updatedProject ? state.projects.map((p) => (p.id === id ? updatedProject : p)) : state.projects,
        currentProject: state.currentProject?.id === id ? updatedProject : state.currentProject,
        isLoading: false,
      }));
    } catch (error) {
      set({ error: 'Failed to update project', isLoading: false });
    }
  },

  deleteProject: async (id) => {
    set({ isLoading: true, error: null });
    try {
      await window.electronAPI.deleteProject(id);
      set((state) => ({
        projects: state.projects.filter((p) => p.id !== id),
        currentProject: state.currentProject?.id === id ? null : state.currentProject,
        isLoading: false,
      }));
    } catch (error) {
      set({ error: 'Failed to delete project', isLoading: false });
    }
  },

  addFile: async (projectId, file) => {
    const fileId = Date.now().toString(36) + Math.random().toString(36).substr(2);
    const newFile: ProjectFile = {
      ...file,
      id: fileId,
      uploadedAt: new Date().toISOString(),
    };

    set((state) => ({
      projects: state.projects.map((p) =>
        p.id === projectId ? { ...p, files: [...p.files, newFile] } : p
      ),
      currentProject:
        state.currentProject?.id === projectId
          ? { ...state.currentProject, files: [...state.currentProject.files, newFile] }
          : state.currentProject,
    }));
  },

  removeFile: async (projectId, fileId) => {
    set((state) => ({
      projects: state.projects.map((p) =>
        p.id === projectId ? { ...p, files: p.files.filter((f) => f.id !== fileId) } : p
      ),
      currentProject:
        state.currentProject?.id === projectId
          ? { ...state.currentProject, files: state.currentProject.files.filter((f) => f.id !== fileId) }
          : state.currentProject,
    }));
  },

  clearError: () => set({ error: null }),
}));
