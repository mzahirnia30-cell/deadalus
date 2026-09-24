import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProjectStore, Project } from '../stores/projectStore';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { Input } from '../components/shared/Input';
import { Dialog, DialogHeader, DialogTitle, DialogBody, DialogFooter } from '../components/shared/Dialog';
import { EmptyState, ProjectIcon } from '../components/shared/EmptyState';
import { useToast, ToastContainer } from '../components/shared/Toast';

export function Projects() {
  const navigate = useNavigate();
  const { projects, isLoading, loadProjects, createProject, deleteProject } = useProjectStore();
  const { toast, toasts, removeToast } = useToast();
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [newProject, setNewProject] = useState({
    name: '',
    description: '',
    type: 'residential' as Project['type'],
  });

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleCreateProject = async () => {
    if (!newProject.name.trim()) {
      toast.error('Project name is required');
      return;
    }

    try {
      await createProject({ ...newProject, tags: [] });
      setIsCreateDialogOpen(false);
      setNewProject({ name: '', description: '', type: 'residential' });
      toast.success('Project created successfully');
    } catch (error) {
      toast.error('Failed to create project');
    }
  };

  const handleDeleteProject = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete "${name}"?`)) {
      try {
        await deleteProject(id);
        toast.success('Project deleted');
      } catch (error) {
        toast.error('Failed to delete project');
      }
    }
  };

  const getStatusColor = (status: Project['status']) => {
    switch (status) {
      case 'active':
        return 'bg-success';
      case 'completed':
        return 'bg-primary-500';
      case 'archived':
        return 'bg-surface-300';
      default:
        return 'bg-surface-300';
    }
  };

  const getTypeLabel = (type: Project['type']) => {
    switch (type) {
      case 'residential':
        return 'Residential';
      case 'commercial':
        return 'Commercial';
      case 'industrial':
        return 'Industrial';
      case 'mixed-use':
        return 'Mixed Use';
      default:
        return 'Other';
    }
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-surface-900 mb-2">Projects</h1>
          <p className="text-surface-500">Manage your architectural projects</p>
        </div>
        <Button onClick={() => setIsCreateDialogOpen(true)}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Project
        </Button>
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="flex justify-center py-12">
          <div className="loading-spinner" />
        </div>
      )}

      {/* Empty state */}
      {!isLoading && projects.length === 0 && (
        <EmptyState
          icon={<ProjectIcon />}
          title="No projects yet"
          description="Create your first architectural project and let DAEDALUS build the workspace around it."
          action={{
            label: 'Create Project',
            onClick: () => setIsCreateDialogOpen(true),
          }}
        />
      )}

      {/* Project grid */}
      {!isLoading && projects.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <Card
              key={project.id}
              hover
              onClick={() => navigate(`/projects/${project.id}`)}
            >
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary-100 rounded-lg flex items-center justify-center">
                    <ProjectIcon className="w-5 h-5 text-primary-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <CardTitle className="truncate">{project.name}</CardTitle>
                    <p className="text-sm text-surface-500 truncate">
                      {getTypeLabel(project.type)}
                    </p>
                  </div>
                  <div className={`w-2 h-2 rounded-full ${getStatusColor(project.status)}`} />
                </div>
              </CardHeader>

              <CardContent>
                <p className="text-sm text-surface-600 line-clamp-2 mb-4">
                  {project.description || 'No description'}
                </p>
                <div className="flex items-center gap-4 text-xs text-surface-500">
                  <span>{project.files?.length || 0} files</span>
                  <span>{project.agentRuns?.length || 0} runs</span>
                </div>
              </CardContent>

              <CardFooter>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-surface-400">
                    Updated {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteProject(project.id, project.name);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      {/* Create project dialog */}
      <Dialog isOpen={isCreateDialogOpen} onClose={() => setIsCreateDialogOpen(false)}>
        <DialogHeader onClose={() => setIsCreateDialogOpen(false)}>
          <DialogTitle>Create New Project</DialogTitle>
        </DialogHeader>
        <DialogBody>
          <div className="space-y-4">
            <Input
              label="Project Name"
              placeholder="Enter project name"
              value={newProject.name}
              onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
            />
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-1">
                Description
              </label>
              <textarea
                className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 placeholder-surface-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                rows={3}
                placeholder="Enter project description"
                value={newProject.description}
                onChange={(e) => setNewProject({ ...newProject, description: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-surface-700 mb-1">
                Project Type
              </label>
              <select
                className="w-full px-3 py-2 bg-surface-50 border border-surface-300 rounded-lg text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                value={newProject.type}
                onChange={(e) => setNewProject({ ...newProject, type: e.target.value as Project['type'] })}
              >
                <option value="residential">Residential</option>
                <option value="commercial">Commercial</option>
                <option value="industrial">Industrial</option>
                <option value="mixed-use">Mixed Use</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setIsCreateDialogOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreateProject}>Create Project</Button>
        </DialogFooter>
      </Dialog>

      {/* Toast notifications */}
      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}
