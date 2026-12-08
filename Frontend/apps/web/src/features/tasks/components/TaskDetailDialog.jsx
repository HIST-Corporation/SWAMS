import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@swams/ui';
import { can } from '@swams/permissions';
import { useSession } from '../../../hooks/useSession.js';
import { useTaskReview, useUpdateTask } from '../hooks/useTasks.js';
import { toDraft, toPatch } from '../utils/draft.js';
import { ChecklistEditor } from './ChecklistEditor.jsx';
import { TaskDetailFields } from './TaskDetailFields.jsx';

/**
 * The task detail panel (§7.6, contract request 22). Last element of the
 * board's model, not a second board: one task's fields, its to-do list, and
 * the lane — as a labelled `select`, so moving work never depends on dragging
 * (WCAG 2.5.7) and works with one pointer or the keyboard.
 *
 * One explicit transaction: the button saves every changed field at once and
 * the server's answer is the only source of truth. A patch it refuses (Review
 * without a reviewer, Revision without a note, blank title) is shown verbatim
 * and nothing flashes as saved. Escape closes — twice when the draft is dirty,
 * so unsaved words are never dropped silently — and focus returns to the card
 * the page remembers.
 *
 * @param {{ task: object, lanes?: object[], tasks?: object[], onClose: () => void }} props
 */
/**
 * The review outcome and what the task waits on. Sign-off is offered only to a
 * manager/HR session and never for work assigned to that same person — the
 * server refuses both, so the panel does not pretend otherwise.
 */
function ReviewPanel({ task, tasks = [], onNotify }) {
  const { t } = useTranslation('tasks');
  const { principal } = useSession();
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [blockerId, setBlockerId] = useState('');
  const { review, addDependency, removeDependency } = useTaskReview({
    onSuccess: (action) => {
      setNote('');
      setAsking(false);
      setBlockerId('');
      const saved =
        action === 'add'
          ? t('dependencies.added')
          : action === 'remove'
            ? t('dependencies.removed')
            : t('reviewOutcome.saved');
      onNotify({ tone: 'success', text: saved });
    },
    onError: (error) => onNotify({ tone: 'error', text: error.message }),
  });

  const status = task.review?.status ?? 'none';
  const blockedBy = task.dependencies?.blockedBy ?? [];
  const canSignOff = can(principal, 'tasks.manage') && task.assignee?.id !== principal?.id;
  // The server decides; the panel offers the form to whoever it would accept:
  // a manager/HR session or the person the task is assigned to.
  const canEditDeps =
    can(principal, 'tasks.write') &&
    (principal?.role !== 'staff' || task.assignee?.id === principal?.id);
  const candidates = tasks.filter(
    (candidate) =>
      candidate.id !== task.id && !blockedBy.some((blocker) => blocker.id === candidate.id),
  );

  return (
    <section
      aria-labelledby="task-review-heading"
      className="border-border bg-surface grid gap-1 rounded-card border p-3"
    >
      <h3 id="task-review-heading" className="text-sm font-medium">
        {t('reviewOutcome.heading')}
      </h3>
      <p className="text-text-muted text-xs">
        {t(`reviewOutcome.${status}`)}
        {task.review?.by ? ` · ${task.review.by.name}` : ''}
      </p>
      <p className="text-text-muted mt-2 text-xs font-medium">{t('dependencies.heading')}</p>
      {blockedBy.length === 0 ? (
        <p className="text-text-faint text-xs">{t('dependencies.none')}</p>
      ) : (
        <ul className="grid gap-0.5 text-xs">
          {blockedBy.map((blocker) => (
            <li key={blocker.id} className="flex items-center justify-between gap-2">
              <span>{blocker.title}</span>
              {canEditDeps ? (
                <button
                  type="button"
                  aria-label={t('dependencies.remove', { title: blocker.title })}
                  disabled={removeDependency.isPending}
                  onClick={() => removeDependency.mutate({ id: task.id, dependsOnId: blocker.id })}
                  className="text-text-muted hover:bg-danger-soft hover:text-danger focus-visible:ring-danger/40 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-input focus-visible:outline-none focus-visible:ring-2"
                >
                  <X aria-hidden="true" size={12} strokeWidth={2} />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {task.dependencies?.blocks ? (
        <p className="text-text-faint text-xs">
          {t('dependencies.blocks', { count: task.dependencies.blocks })}
        </p>
      ) : null}

      {canEditDeps && candidates.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs">
            <span className="font-medium">{t('dependencies.add')}</span>
            <select
              className="border-border bg-surface-sunken focus:border-primary rounded-input border px-2 py-1.5 outline-none"
              value={blockerId}
              onChange={(event) => setBlockerId(event.target.value)}
            >
              <option value="">{t('dependencies.choose')}</option>
              {candidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.title}
                </option>
              ))}
            </select>
          </label>
          <Button
            size="sm"
            variant="secondary"
            disabled={!blockerId || addDependency.isPending}
            onClick={() => addDependency.mutate({ id: task.id, dependsOnId: blockerId })}
          >
            {t('dependencies.addButton')}
          </Button>
        </div>
      ) : null}

      {canSignOff ? (
        <div className="mt-2 grid gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={review.isPending}
              onClick={() => review.mutate({ id: task.id, status: 'approved' })}
            >
              {t('reviewOutcome.approve')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={review.isPending}
              onClick={() => setAsking((current) => !current)}
            >
              {t('reviewOutcome.requestChanges')}
            </Button>
          </div>
          {asking ? (
            <div className="grid gap-2">
              <label className="grid gap-1 text-xs">
                <span className="font-medium">{t('reviewOutcome.note')}</span>
                <textarea
                  className="border-border bg-surface-sunken focus:border-primary rounded-input min-h-16 border px-2 py-1.5 outline-none"
                  value={note}
                  maxLength={500}
                  onChange={(event) => setNote(event.target.value)}
                />
              </label>
              <Button
                size="sm"
                variant="danger"
                disabled={!note.trim() || review.isPending}
                onClick={() =>
                  review.mutate({ id: task.id, status: 'changes_requested', note: note.trim() })
                }
              >
                {t('reviewOutcome.requestChanges')}
              </Button>
            </div>
          ) : null}
          <p className="text-text-faint text-xs">{t('reviewOutcome.hint')}</p>
        </div>
      ) : null}
    </section>
  );
}

export function TaskDetailDialog({ task, lanes = [], tasks = [], onClose }) {
  const { t } = useTranslation('tasks');
  const panelRef = useRef(null);
  const titleRef = useRef(null);
  const [draft, setDraft] = useState(() => toDraft(task));
  const [feedback, setFeedback] = useState(null); // { tone: 'success' | 'error', text }
  const [confirmClose, setConfirmClose] = useState(false);

  const patch = toPatch(draft, task);
  const dirty = Object.keys(patch).length > 0;

  const update = useUpdateTask({
    onSuccess: (response) => {
      setDraft(toDraft(response.record));
      setFeedback({ tone: 'success', text: t('detail.saved') });
    },
    onError: (error) => setFeedback({ tone: 'error', text: error.message }),
  });

  const set = (key) => (event) =>
    setDraft((current) => ({ ...current, [key]: event.target.value }));

  // APG dialog: focus moves inside on open, and the page behind stops scrolling.
  useEffect(() => {
    titleRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const requestClose = () => {
    if (dirty && !confirmClose) {
      setConfirmClose(true);
      return;
    }
    onClose();
  };

  /** Escape closes, Tab cycles inside the panel — the page behind is inert. */
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = [
        ...panelRef.current.querySelectorAll('button, input, select, textarea, [href]'),
      ].filter((node) => !node.disabled);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  const save = (event) => {
    event.preventDefault();
    if (!dirty || update.isPending) return;
    setFeedback(null);
    update.mutate({ id: task.id, patch });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[var(--overlay)]">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-dialog-title"
        className="bg-bg border-border flex h-full w-full flex-col gap-4 overflow-y-auto border-l p-4 sm:max-w-[34rem] sm:p-5"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="grid gap-0.5">
            <p className="text-text-faint text-xs">{t('detail.eyebrow', { id: task.id })}</p>
            <h2 id="task-dialog-title" className="text-md">
              {t('detail.heading')}
            </h2>
          </div>
          <button
            type="button"
            aria-label={t('detail.close')}
            onClick={requestClose}
            className="text-text-muted hover:text-text focus-visible:ring-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-input focus-visible:outline-none focus-visible:ring-2"
          >
            <X aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        </header>

        <form id="task-detail-fields" onSubmit={save} className="grid gap-3">
          <TaskDetailFields draft={draft} onChange={set} titleRef={titleRef} lanes={lanes} />
        </form>

        <ChecklistEditor
          task={task}
          onError={(message) => setFeedback({ tone: 'error', text: message })}
        />

        <ReviewPanel task={task} tasks={tasks} onNotify={setFeedback} />

        {confirmClose ? (
          <div
            role="alert"
            className="border-warning bg-warning-soft grid gap-2 rounded-card border p-3"
          >
            <p className="text-sm">{t('detail.dirty')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" size="sm" onClick={onClose}>
                {t('detail.discard')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setConfirmClose(false)}>
                {t('detail.keepEditing')}
              </Button>
            </div>
          </div>
        ) : null}

        <footer className="border-border mt-auto flex flex-wrap items-center gap-3 border-t pt-4">
          <Button
            type="submit"
            form="task-detail-fields"
            size="sm"
            disabled={!dirty || update.isPending}
            loading={update.isPending}
          >
            {update.isPending ? t('detail.saving') : t('detail.save')}
          </Button>
          <Button variant="secondary" size="sm" onClick={requestClose}>
            {t('detail.cancel')}
          </Button>
          {feedback ? (
            <p
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              className={`text-xs ${feedback.tone === 'error' ? 'text-danger-text' : 'text-success-text'}`}
            >
              {feedback.text}
            </p>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
