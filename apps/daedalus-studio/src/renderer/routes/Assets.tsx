import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { Button } from '../components/shared/Button';
import { EmptyState, FileIcon } from '../components/shared/EmptyState';
import { useToast } from '../components/shared/Toast';
import { useAssetsStore } from '../stores/assetsStore';

export function Assets() {
  const { items, loading, error, upload, uploadBuffer, refresh, remove } = useAssetsStore();
  const [uploadingFiles, setUploadingFiles] = React.useState<string[]>([]);
  const { toast } = useToast();

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (error) {
      toast.error(error);
    }
  }, [error, toast]);

  const handleUpload = useCallback(async () => {
    const filePaths = await window.electronAPI.pickFiles();
    if (!filePaths || filePaths.length === 0) return;
    setUploadingFiles([...filePaths]);
    try {
      for (const fp of filePaths) {
        await upload(fp);
      }
      toast.success(`${filePaths.length} file(s) uploaded.`);
    } finally {
      setUploadingFiles([]);
    }
  }, [upload, toast]);

  // Drag + drop handler: route files through uploadBuffer so the OS dialog is
  // skipped entirely and upload progress is reflected per-file.
  const handleDrop = useCallback(
    async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.currentTarget.classList.remove('drag-over');
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      setUploadingFiles(files.map((f) => f.name));
      try {
        for (const f of files) {
          const buf = await f.arrayBuffer();
          await uploadBuffer(f.name, f.type || '', buf);
        }
        toast.success(`${files.length} file(s) dropped and uploaded.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        toast.error(msg);
      } finally {
        setUploadingFiles([]);
      }
    },
    [uploadBuffer, toast]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.classList.add('drag-over');
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.classList.remove('drag-over');
  }, []);

  const handleRemove = useCallback(
    async (id: string, name: string) => {
      if (window.confirm(`Delete "${name}"?`)) {
        await remove(id);
      }
    },
    [remove]
  );

  const stats = {
    total: items.length,
    images: items.filter((i) => i.type === 'image').length,
    documents: items.filter((i) => i.type === 'document').length,
    size: items.reduce((acc, i) => acc + (i.size || 0), 0),
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

    return (
    <div
      className="page drop-zone"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
    >
      <style>{`
        .drop-zone.drag-over {
          outline: 2px dashed var(--color-primary);
          outline-offset: -4px;
          background: color-mix(in srgb, var(--color-surface)/1, transparent);
        }
      `}</style>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-surface-900 mb-2">Assets</h1>
          <p className="text-surface-500">Manage project files, images, and documents</p>
        </div>
        <Button variant="ghost" onClick={handleUpload} loading={loading}>
          <svg
            className="w-4 h-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
            />
          </svg>
          {loading ? 'Uploading...' : 'Upload Files'}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <Card>
          <CardContent>
            <p className="text-2xl font-bold text-surface-900">{stats.total}</p>
            <p className="text-sm text-surface-500">Total files</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold text-surface-900">{stats.images}</p>
            <p className="text-sm text-surface-500">Images</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold text-surface-900">{stats.documents}</p>
            <p className="text-sm text-surface-500">Documents</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-2xl font-bold text-surface-900">{formatBytes(stats.size)}</p>
            <p className="text-sm text-surface-500">Storage used</p>
          </CardContent>
        </Card>
      </div>

      {uploadingFiles.length > 0 && (
        <div className="mb-4 p-3 bg-surface-50 rounded-lg text-sm text-surface-700">
          Uploading {uploadingFiles.length} file(s)...
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<FileIcon />}
          title="No assets uploaded"
          description="Upload images, PDFs, 3D models, and other files to your project."
          action={{ label: 'Upload Files', onClick: handleUpload }}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <Card
              key={item.id}
              onClick={() => window.electronAPI.sysOpen(item.path)}
            >
              <CardHeader>
                <CardTitle className="text-base truncate">{item.name}</CardTitle>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={
                      <svg
                        className="w-3 h-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M10 6h4m-2 0v6m0 0v6m0-6l-2-2m2 2l2 2"
                        />
                      </svg>
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      window.electronAPI.sysOpen(item.path);
                    }}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={
                      <svg
                        className="w-3 h-3"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemove(item.id, item.name);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-surface-400 mb-1">
                  {formatBytes(item.size || 0)} · {item.type}
                </p>
                <p className="text-xs text-surface-400 truncate">{item.path}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
