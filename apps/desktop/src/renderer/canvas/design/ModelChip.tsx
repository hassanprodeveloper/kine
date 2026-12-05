// Model chip (DL-93, A-93): a kit Button that opens a kit Menu of the usable video models, on the live video card (U5-T01).
import { Button } from '../../ui/kit/Button';
import { Menu, MenuItem, MenuTrigger } from '../../ui/kit/Menu';
import { Icon } from '../../shell/icons';
import css from './ModelChip.module.css';

export interface ModelChipItem {
  id: string;
  name: string;
  /** The model that applies when the shot has none: marked "Default". */
  isDefault: boolean;
  /** The shot's own model. */
  selected: boolean;
}

export interface ModelChipProps {
  label: string;
  items: readonly ModelChipItem[];
  open: boolean;
  onOpenChange(open: boolean): void;
  onPick(id: string): void;
  disabled?: boolean;
}

export function ModelChip({ label, items, open, onOpenChange, onPick, disabled = false }: ModelChipProps) {
  const selected = items.filter((m) => m.selected).map((m) => m.id);
  return (
    <MenuTrigger isOpen={open} onOpenChange={onOpenChange}>
      <Button size="sm" className="nodrag" data-testid="model-chip" isDisabled={disabled}>
        {label}
        <Icon name="chevd" size={14} />
      </Button>
      <Menu aria-label="Video model" data-testid="model-menu" selectionMode="single" selectedKeys={selected} onAction={(key) => { onPick(String(key)); onOpenChange(false); }}>
        {items.length === 0 ? <MenuItem id="none" isDisabled textValue="No video model is available">No video model is available</MenuItem> : null}
        {items.map((m) => (
          <MenuItem key={m.id} id={m.id} textValue={m.name}>
            <span>{m.name}</span>
            {m.isDefault ? <span className={css['tag']}>Default</span> : null}
          </MenuItem>
        ))}
      </Menu>
    </MenuTrigger>
  );
}
