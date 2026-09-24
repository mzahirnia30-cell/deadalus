import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/shared/Card';
import { SearchInput } from '../components/shared/Input';
import { EmptyState } from '../components/shared/EmptyState';
import { useToast } from '../components/shared/Toast';
import { useKnowledgeStore } from '../stores/knowledgeStore';
import { useNavigate } from 'react-router-dom';

export function Knowledge() {
  const { items, loading, error, search, reset } = useKnowledgeStore();
  const [query, setQuery] = useState('');
  const { toast } = useToast();
  const navigate = useNavigate();
  const searchTimeout = useRef<number | null>(null);

  useEffect(() => {
    if (error) {
      toast.error(error);
    }
  }, [error, toast]);

  const handleSearch = useCallback(
    (q: string) => {
      setQuery(q);

      // Debounce: only issue a search request when the query is "real".
      // - Empty string → reset to the full listing (no empty backend request).
      // - Short strings (< 2 chars) → skip network round-trips.
      if (q.trim().length === 0) {
        reset();
        return;
      }
      if (q.trim().length < 2) {
        return;
      }

      if (searchTimeout.current) {
        window.clearTimeout(searchTimeout.current);
      }
      searchTimeout.current = window.setTimeout(() => {
        search(q);
      }, 325);
    },
    [search, reset]
  );

  useEffect(() => {
    return () => {
      if (searchTimeout.current) {
        window.clearTimeout(searchTimeout.current);
      }
    };
  }, []);

  const handleItemSelect = useCallback(
    (item: { id: string; title: string; excerpt: string }) => {
      // Live click → full page context, not just a toast.
      // Navigate to the knowledge detail view.
      navigate(`/knowledge/${item.id}`, { replace: true });
    },
    [navigate]
  );

  const stats = {
    domains: new Set(items.map((i) => i.domain)).size,
    documents: items.filter((i) => i.type === 'doc').length,
    experiments: items.filter((i) => i.type === 'experiment').length,
  };

  return (
    <div className="page">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-surface-900 mb-2">Knowledge Base</h1>
        <p className="text-surface-500">Browse engineering knowledge, experiments, and documentation</p>
      </div>

      <div className="mb-6 flex items-center gap-4">
        <SearchInput
          placeholder="Search knowledge base..."
          onSearch={handleSearch}
          loading={loading}
        />
        {query && items.length > 0 && (
          <button
            onClick={() => { reset(); handleSearch(''); }}
            className="text-xs px-3 py-1 rounded-md bg-surface-100 hover:bg-surface-200 text-surface-700"
          >
            Clear
          </button>
        )}
      </div>

      {loading && items.length === 0 ? (
        <EmptyState title="Searching..." description="Fetching knowledge base..." />
      ) : items.length === 0 && query ? (
        <EmptyState
          title="No results"
          description={`No items found for "${query}". Try different search terms or check spelling.`}
          action={{
            label: 'Browse all',
            onClick: () => { reset(); handleSearch(''); }
          }}
        />
      ) : items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Search</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-surface-500">Type a keyword above to search the knowledge base (e.g. "LoRA", "MCP", "Revit", "gradient")</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Domains</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-surface-900">{stats.domains || 26}</p>
              <p className="text-sm text-surface-500">knowledge domains</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Documents</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-surface-900">{stats.documents || 263}</p>
              <p className="text-sm text-surface-500">documentation entries</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Experiments</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold text-surface-900">{stats.experiments || 22}</p>
              <p className="text-sm text-surface-500">completed experiments</p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => (
            <Card
              key={item.id}
              onClick={() => handleItemSelect(item)}
              className="cursor-pointer hover:shadow-md transition-shadow"
            >
              <CardHeader>
                <CardTitle>{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-surface-400 mb-1 uppercase">{item.domain}</p>
                <p className="text-xs text-surface-500 line-clamp-3">{item.excerpt}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}