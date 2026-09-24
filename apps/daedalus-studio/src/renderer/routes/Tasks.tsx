import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useChatStore } from '../stores/chatStore';
import { Button } from '../components/shared/Button';
import { STATUS_CLASS, STATUS_GLYPH, taskProgress, type TaskItem } from '../services/taskRunner';

// Tasks - the register of every task a run has defined.
//
// Task mode decomposes a brief into tasks inside a conversation; this page is
// that same data read as a register: every conversation that has tasks, the
// status of each task, and the plan/result it actually produced. It is read-
// only, and the counts come from the same taskProgress() the chat panel uses,
// so the two can never disagree about a status.
export function Tasks() {
  const conversations = useChatStore((s) => s.conversations);
  const hydrate = useChatStore((s) => s.hydrate);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const navigate = useNavigate();

  useEffect(() => { void hydrate(); }, [hydrate]);

  const runs = conversations
    .filter((c) => (c.tasks || []).length > 0)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const all: TaskItem[] = runs.flatMap((c) => c.tasks || []);
  const p = taskProgress(all);

  const openRun = (id: string) => {
    selectConversation(id);
    navigate('/chat');
  };

  return (
    <div className="page">
      <div>
        <h1 className="os-display">Tasks</h1>
        <p className="os-caption">
          Every task a task-mode run defined, with the status it really reached. A task that
          did not run is reported as failed or blocked, never as done.
        </p>
      </div>

      <div className="tiles">
        <div className="tile"><div className="k">Tasks defined</div><div className="v os-num">{p.total}</div><div className="n">across {runs.length} run{runs.length === 1 ? '' : 's'}</div></div>
        <div className="tile"><div className="k">Done</div><div className="v os-num">{p.done}</div><div className="n">{p.pct}% of the list closed</div></div>
        <div className="tile"><div className="k">Failed</div><div className="v os-num">{p.failed}</div><div className="n">ran, did not succeed</div></div>
        <div className="tile"><div className="k">Blocked</div><div className="v os-num">{p.blocked}</div><div className="n">stopped by a permission, not by the model</div></div>
      </div>

      {!runs.length && (
        <div className="card">
          <div className="card-head"><h3>No tasks yet</h3></div>
          <div className="p-3 space-y-3">
            <p className="os-caption">
              Task mode turns a brief into tasks inside a conversation: switch the chat to
              Plan, Build or Plan + Build and send the brief. Every task, its plan and its
              result land here.
            </p>
            <Button variant="primary" size="sm" onClick={() => navigate('/chat')}>Open the chat</Button>
          </div>
        </div>
      )}

      {runs.map((c) => {
        const tasks = c.tasks || [];
        const cp = taskProgress(tasks);
        return (
          <section key={c.id} className="card" aria-label={'Tasks in ' + c.title}>
            <div className="card-head">
              <span className="dot" data-live={cp.active ? 'true' : undefined} aria-hidden="true" />
              <h3 className="truncate">{c.title}</h3>
              <span className="flex-1" />
              <span className="pill">{cp.done}/{cp.total} done</span>
              <button type="button" className="pill" onClick={() => openRun(c.id)} title="Open this conversation in the chat">open run</button>
            </div>
            {tasks.map((t) => (
              <div key={t.id} className="row">
                <span className={STATUS_CLASS[t.status]} title={t.status} aria-label={t.status}>{STATUS_GLYPH[t.status]}</span>
                <div className="grow">
                  <div className="text-surface-800">{t.title}</div>
                  {t.plan && (
                    <details className="mt-0.5">
                      <summary className="cursor-pointer text-[11px] text-surface-500">plan</summary>
                      <div className="whitespace-pre-wrap text-[11px] text-surface-600 mt-1">{t.plan}</div>
                    </details>
                  )}
                  {t.result && (
                    <details className="mt-0.5">
                      <summary className="cursor-pointer text-[11px] text-surface-500">result</summary>
                      <div className="whitespace-pre-wrap text-[11px] text-surface-600 mt-1">{t.result}</div>
                    </details>
                  )}
                  {t.note && <div className="text-[11px] text-error mt-0.5">{t.note}</div>}
                </div>
                <span className="os-num text-[11px] text-surface-400 whitespace-nowrap">{t.status}{t.steps ? ' / ' + t.steps + ' steps' : ''}</span>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
