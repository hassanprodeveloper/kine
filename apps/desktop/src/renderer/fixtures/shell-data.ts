// Static shell content shared by the reference screens (reference/home-a-*.html, canvas-app-view.html).
import type { StatusBarProps } from '../shell/StatusBar';
import type { SidebarProject } from '../shell/Sidebar';
import type { TabSpec } from '../shell/TitleBar';

export const REF_TABS: TabSpec[] = [
  { id: 'home', label: 'Home', kind: 'home' },
  { id: 'card-film', label: 'Card Film', kind: 'project' },
  { id: 'last-ferry', label: 'The Last Ferry', kind: 'project' },
];

export const REF_PROJECTS: SidebarProject[] = [
  { id: 'card-film', name: 'Card Film', meta: '0%' },
  { id: 'last-ferry', name: 'The Last Ferry', meta: '34%' },
  { id: 'product-spot', name: 'Product Spot 30s', meta: 'Done' },
];

export const REF_STATUS: StatusBarProps = {
  items: [
    { label: 'Claude Code', tone: 'success' },
    { label: 'BytePlus', tone: 'success' },
    { label: 'Kling: no key', tone: 'warning' },
  ],
  right: ['412 GB free', '2 generations running'],
};
