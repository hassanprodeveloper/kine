import styles from './Gallery.module.css';
import { Home, Inbox, Plus, Search, Settings } from 'lucide-react';
import { AppFrame, Badge, Button, EmptyState, IconButton, Input, NavRow, Panel, SectionHeader, TextArea, Tooltip } from './index';

const icon = { size: 16, strokeWidth: 1.5 } as const;

/** Test-only primitive showcase, reachable at `#ui-gallery` (e2e/ui.spec.ts). */
export default function Gallery() {
  return (
    <AppFrame
      sidebar={
        <>
          <Input placeholder="Search" aria-label="Search projects" data-ui="input" />
          <NavRow icon={<Home {...icon} />} selected data-ui="navrow">
            Home
          </NavRow>
          <NavRow icon={<Settings {...icon} />}>Settings</NavRow>
          <SectionHeader actions={<IconButton icon={<Plus {...icon} />} label="New project" data-ui="iconbutton" />}>
            Projects
          </SectionHeader>
        </>
      }
      topBar="Gallery"
      statusBar="Ready"
    >
      <div data-ui="gallery" className={styles['gallery']}>
        <Panel data-ui="panel" className={styles['row']}>
          <Button variant="primary" data-ui="button-primary">
            Primary
          </Button>
          <Button variant="secondary" data-ui="button-secondary">
            Secondary
          </Button>
          <Button variant="ghost" data-ui="button-ghost">
            Ghost
          </Button>
          <Button disabled data-ui="button-disabled">
            Disabled
          </Button>
          <Badge tone="success">Ready</Badge>
          <Badge tone="warning">Paused</Badge>
          <Badge tone="danger">Failed</Badge>
          <Badge tone="accent">Active</Badge>
          <Badge tone="neutral">Idle</Badge>
          <Tooltip text="Search tip">
            <IconButton icon={<Search {...icon} />} label="Search" data-ui="tooltip" />
          </Tooltip>
          <TextArea size="lg" placeholder="Paste script" aria-label="Script" data-ui="textarea" />
        </Panel>
        <EmptyState icon={<Inbox {...icon} />} title="Nothing here yet" subtitle="Create a project to begin." />
      </div>
    </AppFrame>
  );
}
