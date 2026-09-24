import React from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { Dashboard } from './routes/Dashboard';
import { Chat } from './routes/Chat';
import { Projects } from './routes/Projects';
import { Design } from './routes/Design';
import { Workspace3D } from './routes/Workspace3D';
import { Agents } from './routes/Agents';
import { AgentTeams } from './routes/AgentTeams';
import { Knowledge } from './routes/Knowledge';
import { Tasks } from './routes/Tasks';
import { Validation } from './routes/Validation';
import { Assets } from './routes/Assets';
import { Settings } from './routes/Settings';
import { ErrorBoundary } from './components/shared/ErrorBoundary';

function App() {
  return (
    // A crash inside any screen shows the real error instead of a blank window.
    <ErrorBoundary>
    <HashRouter>
      <Routes>
        <Route path="/" element={<MainLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:id" element={<Projects />} />
          <Route path="design" element={<Design />} />
          <Route path="workspace3d" element={<Workspace3D />} />
          <Route path="agents" element={<Agents />} />
          <Route path="chat" element={<Chat />} />
          <Route path="agent-teams" element={<AgentTeams />} />
          <Route path="knowledge" element={<Knowledge />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="validation" element={<Validation />} />
          <Route path="assets" element={<Assets />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </HashRouter>
    </ErrorBoundary>
  );
}

export default App;
