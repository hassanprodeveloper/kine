import { useVirtualizer } from '@tanstack/react-virtual';
import { Film, FolderOpen, Pencil, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { ProjectRegistryEntry } from '@kine/schema';
import { Badge, Button, EmptyState, IconButton, Input } from '../ui';
import styles from './ProjectList.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export function formatLastOpened(ts: number | null): string {
  if (ts === null) return 'Never opened';
  return `Opened ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(ts)}`;
}

export function progressLabel(progress: ProjectRegistryEntry['progress']): string {
  return progress === null ? 'No shots yet' : `${progress.approved} of ${progress.total} shots approved`;
}

/** The thrown value's message, or a generic fallback (errors arrive as `KineRequestError`). */
export function messageOf(err: unknown): string {
  return err instanceof Error && err.message !== '' ? err.message : 'Something went wrong';
}

/** `project.open` answers a stale lock from another host with a message ending "Open anyway?" (10 §9). */
export function isTakeOverQuestion(err: unknown): boolean {
  return err instanceof Error && (err as { code?: string }).code === 'locked' && err.message.endsWith('Open anyway?');
}

export type RowMode = 'view' | 'rename' | 'trash';

export interface ProjectRowProps {
  project: ProjectRegistryEntry;
  mode: RowMode;
  draft: string;
  onDraft(name: string): void;
  onOpen(): void;
  /** Shown beside the paused badge (V13-T13). */
  onResume?(): void;
  onStartRename(): void;
  onStartTrash(): void;
  onCancel(): void;
  onSubmitRename(): void;
  onConfirmTrash(): void;
}

/** One registry row: name, thumbnail slot, last opened, progress, badges, and the rename / trash controls. */
export function ProjectRow(p: ProjectRowProps) {
  const { project } = p;
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    p.onSubmitRename();
  };
  return (
    <div className={styles['row']} data-project-id={project.id}>
      <div className={styles['thumb']} aria-hidden="true">
        <Film {...ICON} />
      </div>
      <div className={styles['main']}>
        {p.mode === 'rename' ? (
          <form className={styles['inline']} onSubmit={submit}>
            <Input
              aria-label="Film name"
              value={p.draft}
              onChange={(e) => p.onDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && p.onCancel()}
              autoFocus
            />
            <Button type="submit" variant="primary" disabled={p.draft.trim() === ''}>
              Save
            </Button>
            <Button variant="ghost" onClick={p.onCancel}>
              Cancel
            </Button>
          </form>
        ) : (
          <button type="button" className={styles['name']} onClick={p.onOpen} aria-label={`Open ${project.name}`}>
            {project.name}
          </button>
        )}
        <div className={styles['meta']}>
          <span>{formatLastOpened(project.lastOpenedAt)}</span>
          <span>{progressLabel(project.progress)}</span>
          {project.pausedReason !== null ? <Badge tone="warning">{`Paused: ${project.pausedReason}`}</Badge> : null}
          {project.pausedReason !== null && p.onResume ? (
            <Button className="k-btn--sm" onClick={p.onResume} aria-label={`Resume ${project.name}`}>
              Resume
            </Button>
          ) : null}
          {project.missing ? <Badge tone="danger">Missing</Badge> : null}
        </div>
      </div>
      {p.mode === 'trash' ? (
        <div className={styles['inline']} role="group" aria-label={`Move ${project.name} to the trash?`}>
          <span className={styles['confirm']}>Move to trash?</span>
          <Button variant="primary" onClick={p.onConfirmTrash}>
            Move to trash
          </Button>
          <Button variant="ghost" onClick={p.onCancel}>
            Cancel
          </Button>
        </div>
      ) : p.mode === 'view' ? (
        <div className={styles['actions']}>
          <IconButton icon={<Pencil {...ICON} />} label={`Rename ${project.name}`} onClick={p.onStartRename} />
          <IconButton icon={<Trash2 {...ICON} />} label={`Move ${project.name} to trash`} onClick={p.onStartTrash} />
        </div>
      ) : null}
    </div>
  );
}

export interface ProjectListProps {
  projects: ProjectRegistryEntry[];
  onOpen(id: string): void;
  onResume?(id: string): void;
  /** Resolve true when the rename took effect, so the row leaves edit mode. */
  onRename(id: string, name: string): Promise<boolean>;
  onTrash(id: string): Promise<boolean>;
}

/** Two text lines per row; the real height is measured per row. */
function estimateRowHeight(): number {
  if (typeof document === 'undefined') return 0; // server render (unit tests)
  const row = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--size-row'));
  return Number.isFinite(row) ? row * 2 : 0;
}

export function ProjectList({ projects, onOpen, onResume, onRename, onTrash }: ProjectListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edit, setEdit] = useState<{ id: string; mode: 'rename' | 'trash'; draft: string } | null>(null);
  const virtual = useVirtualizer({
    count: projects.length,
    getScrollElement: () => scroller.current,
    estimateSize: estimateRowHeight,
    getItemKey: (i) => projects[i]!.id,
    overscan: 6,
  });
  return (
    <div ref={scroller} className={styles['scroller']}>
      <div className={styles['list']} role="list" style={{ height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => {
          const project = projects[item.index]!;
          const mine = edit?.id === project.id ? edit : null;
          return (
            <div
              key={item.key}
              ref={virtual.measureElement}
              data-index={item.index}
              role="listitem"
              className={styles['slot']}
              style={{ transform: `translateY(${item.start}px)` }}
            >
              <ProjectRow
                project={project}
                mode={mine?.mode ?? 'view'}
                draft={mine?.draft ?? project.name}
                onDraft={(draft) => setEdit((e) => (e ? { ...e, draft } : e))}
                onOpen={() => onOpen(project.id)}
                {...(onResume ? { onResume: () => onResume(project.id) } : {})}
                onStartRename={() => setEdit({ id: project.id, mode: 'rename', draft: project.name })}
                onStartTrash={() => setEdit({ id: project.id, mode: 'trash', draft: project.name })}
                onCancel={() => setEdit(null)}
                onSubmitRename={() => void onRename(project.id, (mine?.draft ?? '').trim()).then((ok) => ok && setEdit(null))}
                onConfirmTrash={() => void onTrash(project.id).then((ok) => ok && setEdit(null))}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ProjectsBodyProps extends Omit<ProjectListProps, 'projects'> {
  /** `null` while the first `projects.list` is loading. */
  projects: ProjectRegistryEntry[] | null;
}

/** Loading, empty (EmptyState) or the virtualized list. */
export function ProjectsBody({ projects, ...handlers }: ProjectsBodyProps) {
  if (projects === null) return <div data-state="loading" aria-busy="true" />;
  if (projects.length === 0) {
    return (
      <EmptyState
        icon={<FolderOpen {...ICON} />}
        title="No films yet"
        subtitle="Create your first film to get started."
      />
    );
  }
  return <ProjectList projects={projects} {...handlers} />;
}
