// `?fixture=ui-kit-spike` (P0-T01): every kit component on Kine tokens, one canvas node and one video bar built from kit parts.
// Static data, no bridge calls. Spike only: no production screen imports ui/kit.
import { useEffect, useRef, useState } from 'react';
import clipUrl from '../../../../../../../tooling/fake-provider/media/clip.mp4?url';
import { PlayerBar } from '../PlayerBar';
import { X, Plus, Bold, Italic, Link2, Ellipsis, Moon, Sun } from 'lucide-react';
import { Button } from '../Button';
import { IconButton } from '../IconButton';
import { Checkbox } from '../Checkbox';
import { ComboBox, ComboBoxItem } from '../ComboBox';
import { Dialog, DialogBody, DialogFooter, DialogTrigger, Heading } from '../Dialog';
import { GridList, GridListItem } from '../GridList';
import { ListBox, ListBoxItem } from '../ListBox';
import { Menu, MenuItem, MenuTrigger } from '../Menu';
import { Modal } from '../Modal';
import { ProgressBar } from '../ProgressBar';
import { Radio, RadioGroup } from '../RadioGroup';
import { Select, SelectItem } from '../Select';
import { Slider } from '../Slider';
import { Switch } from '../Switch';
import { Tab, TabList, TabPanel, TabPanels, Tabs } from '../Tabs';
import { TextField } from '../TextField';
import { ToggleButton } from '../ToggleButton';
import { ToggleButtonGroup } from '../ToggleButtonGroup';
import { Tooltip, TooltipTrigger } from '../Tooltip';
import { Table, TableHeader, Column, TableBody, Row, Cell } from '../Table';
import { Tree, TreeItem } from '../Tree';
import { Disclosure, DisclosureGroup, DisclosureHeader, DisclosurePanel } from '../Disclosure';
import { Toolbar } from '../Toolbar';
import { NumberField } from '../NumberField';
import { SearchField } from '../SearchField';
import { TextArea } from '../TextField';
import { Meter } from '../Meter';
import { DropZone, Text } from '../DropZone';
import { FileTrigger } from '../FileTrigger';
import { Tag, TagGroup } from '../TagGroup';
import { Breadcrumb, Breadcrumbs } from '../Breadcrumbs';
import { Separator } from '../Separator';
import { FormMessage } from '../Form';
import './../theme.css';
import './UiKitSpike.css';

const TAKES = ['Take 1', 'Take 2', 'Take 3', 'Take 4'];
const SHOT_ROWS = [['s1', 'Shot 01', 'Wide', '4 s'], ['s2', 'Shot 02', 'Medium', '6 s'], ['s3', 'Shot 03', 'Close-up', '3 s'], ['s4', 'Shot 04', 'Wide', '5 s']];
const SHOTS = ['Wide', 'Medium', 'Close-up'];

// U0-T07: a dirty-aware Modal with a field, a Menu inside it and a Cancel/Save DialogFooter.
function RenameShotModal() {
  const [name, setName] = useState('');
  return (
    <DialogTrigger onOpenChange={(o) => { if (o) setName(''); }}>
      <Button variant="secondary">Rename shot</Button>
      <Modal isDirty={name !== ''}>
        <Dialog>
          {({ close }) => (
            <>
              <Heading slot="title">Rename shot</Heading>
              <DialogBody>
                <TextField label="Shot name" value={name} onChange={setName} />
                <MenuTrigger>
                  <Button variant="quiet">Shot actions</Button>
                  <Menu aria-label="Shot actions">
                    <MenuItem id="dup">Duplicate shot</MenuItem>
                    <MenuItem id="del">Delete shot</MenuItem>
                  </Menu>
                </MenuTrigger>
              </DialogBody>
              <DialogFooter>
                <Button variant="secondary" onPress={close}>Cancel</Button>
                <Button variant="primary" onPress={close}>Save</Button>
              </DialogFooter>
            </>
          )}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}

// U0-T07 (DUX5): a body longer than the window scrolls inside the dialog.
function LongNotesModal() {
  return (
    <DialogTrigger>
      <Button variant="secondary">Long notes</Button>
      <Modal>
        <Dialog>
          {({ close }) => (
            <>
              <Heading slot="title">Long notes</Heading>
              <DialogBody>
                {Array.from({ length: 40 }, (_, i) => (
                  <p key={i}>Note {i + 1}. The camera holds on the harbour while the light fades and the crowd thins out.</p>
                ))}
              </DialogBody>
              <DialogFooter>
                <Button variant="secondary" onPress={close}>Cancel</Button>
                <Button variant="primary" onPress={close}>Done</Button>
              </DialogFooter>
            </>
          )}
        </Dialog>
      </Modal>
    </DialogTrigger>
  );
}

export default function UiKitSpike() {
  const readTheme = (): 'dark' | 'light' => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  if (document.documentElement.getAttribute('data-theme') === null) document.documentElement.setAttribute('data-theme', 'dark');
  const [theme, setTheme] = useState<'dark' | 'light'>(readTheme);
  const [open, setOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // P0-6: the label follows the document's data-theme, also when a script sets it directly.
  useEffect(() => {
    const obs = new MutationObserver(() => setTheme(readTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    setTheme(readTheme());
    return () => obs.disconnect();
  }, []);
  const setT = (t: 'dark' | 'light') => {
    document.documentElement.setAttribute('data-theme', t);
    setTheme(t);
  };

  return (
    <div className="spike">
      <div className="spike__bar">
        <h1 className="spike__title title-lg">UI kit spike</h1>
        <Button variant="secondary" onPress={() => setT(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
        </Button>
      </div>

      <div className="spike__grid">
        <section className="spike__section" aria-labelledby="spike-controls">
          <h2 id="spike-controls" className="heading">Controls</h2>
          <div className="spike__row">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="quiet">Quiet</Button>
            <Button variant="primary" isDisabled>Disabled</Button>
          </div>
          <div className="spike__row">
            <Button variant="danger">Danger</Button>
            <Button variant="secondary" isDisabled>Disabled secondary</Button>
            <Button variant="quiet" isDisabled>Disabled quiet</Button>
            <Button variant="danger" isDisabled>Disabled danger</Button>
          </div>
          <div className="spike__row">
            <Button variant="primary" size="sm">Primary sm</Button>
            <Button variant="secondary" size="sm">Secondary sm</Button>
            <Button variant="quiet" size="sm">Quiet sm</Button>
            <Button variant="danger" size="sm">Danger sm</Button>
          </div>
          <div className="spike__row">
            <IconButton icon={X} aria-label="Close icon" />
            <IconButton icon={Plus} aria-label="Add icon" variant="secondary" />
            <IconButton icon={Plus} aria-label="Add icon small" size="sm" />
            <IconButton icon={X} aria-label="Close icon disabled" isDisabled />
          </div>
          <ToggleButtonGroup aria-label="Shot size" defaultSelectedKeys={['Wide']} selectionMode="single">
            {SHOTS.map((s) => (
              <ToggleButton key={s} id={s} variant="secondary">{s}</ToggleButton>
            ))}
          </ToggleButtonGroup>
          <TextField label="Scene title" defaultValue="Night crossing" />
          <div className="spike__row">
            <Checkbox defaultSelected>Lock script</Checkbox>
            <Switch defaultSelected>Auto-generate</Switch>
          </div>
          <div className="spike__row">
            <Switch>Off</Switch>
            <Switch isDisabled>Disabled off</Switch>
            <Switch isDisabled defaultSelected>Disabled on</Switch>
          </div>
          <FormMessage>Provider key is invalid.</FormMessage>
          <FormMessage tone="help">Keys stay in the OS vault.</FormMessage>
          <RadioGroup label="Aspect ratio" defaultValue="16:9" orientation="horizontal">
            <Radio value="16:9">16:9</Radio>
            <Radio value="9:16">9:16</Radio>
            <Radio value="1:1">1:1</Radio>
          </RadioGroup>
          <Slider label="Duration" defaultValue={6} minValue={1} maxValue={12} thumbLabels={['Duration']} />
          <ProgressBar label="Rendering" value={62} />
        </section>

        <section className="spike__section" aria-labelledby="spike-overlays">
          <h2 id="spike-overlays" className="heading">Overlays</h2>
          <div className="spike__row">
            <MenuTrigger>
              <Button variant="secondary">Actions</Button>
              <Menu aria-label="Actions">
                <MenuItem id="dup">Duplicate</MenuItem>
                <MenuItem id="ren">Rename</MenuItem>
                <MenuItem id="del">Delete</MenuItem>
              </Menu>
            </MenuTrigger>
            <TooltipTrigger>
              <Button variant="quiet" aria-label="More options"><Ellipsis size={16} aria-hidden /></Button>
              <Tooltip>More options</Tooltip>
            </TooltipTrigger>
            <DialogTrigger isOpen={open} onOpenChange={setOpen}>
              <Button variant="primary">Open dialog</Button>
              <Modal>
                <Dialog>
                  {({ close }) => (
                    <>
                      <Heading slot="title">Approve S05 · Night crossing?</Heading>
                      <DialogBody>
                        <p>Approving locks the scene text, characters, looks and location.</p>
                      </DialogBody>
                      <DialogFooter>
                        <Button variant="secondary" onPress={close}>Cancel</Button>
                        <Button variant="primary" onPress={close}>Approve scene</Button>
                      </DialogFooter>
                    </>
                  )}
                </Dialog>
              </Modal>
            </DialogTrigger>
            <RenameShotModal />
            <LongNotesModal />
          </div>
          <Select label="Model" defaultSelectedKey="veo">
            <SelectItem id="veo">Veo</SelectItem>
            <SelectItem id="kling">Kling</SelectItem>
            <SelectItem id="sora">Sora</SelectItem>
          </Select>
          <ComboBox label="Character" placeholder="Choose a character">
            <ComboBoxItem id="mara">Mara</ComboBoxItem>
            <ComboBoxItem id="idris">Idris</ComboBoxItem>
            <ComboBoxItem id="noor">Noor</ComboBoxItem>
          </ComboBox>
        </section>

        <section className="spike__section" aria-labelledby="spike-lists">
          <h2 id="spike-lists" className="heading">Lists</h2>
          <Tabs>
            <TabList aria-label="Scene views">
              <Tab id="script">Script</Tab>
              <Tab id="shots">Shots</Tab>
              <Tab id="takes">Takes</Tab>
            </TabList>
            <TabPanels>
              <TabPanel id="script">Scene script</TabPanel>
              <TabPanel id="shots">Shot list</TabPanel>
              <TabPanel id="takes">Take strip</TabPanel>
            </TabPanels>
          </Tabs>
          <ListBox aria-label="Locations" selectionMode="single" defaultSelectedKeys={['dock']}>
            <ListBoxItem id="dock">Harbour dock</ListBoxItem>
            <ListBoxItem id="alley">Back alley</ListBoxItem>
            <ListBoxItem id="roof">Rooftop</ListBoxItem>
          </ListBox>
          <GridList aria-label="Takes" className="spike__thumbs" selectionMode="single" layout="grid">
            {TAKES.map((t) => (
              <GridListItem key={t} id={t} textValue={t}>
                <span className="spike__thumb" aria-hidden />
                {t}
              </GridListItem>
            ))}
          </GridList>
        </section>

        <section className="spike__section" aria-labelledby="spike-parts">
          <h2 id="spike-parts" className="heading">Kine parts</h2>
          <div className="spike__node">
            <div className="spike__node-head">
              <span className="heading">Shot 03 · Dock</span>
              <Button variant="quiet" aria-label="Node menu"><Ellipsis size={16} aria-hidden /></Button>
            </div>
            <div className="spike__node-body">
              <TextField label="Prompt" defaultValue="Mara steps onto the wet dock" />
              <Select label="Camera" defaultSelectedKey="dolly">
                <SelectItem id="dolly">Dolly in</SelectItem>
                <SelectItem id="static">Static</SelectItem>
              </Select>
            </div>
            <div className="spike__node-foot">
              <Button variant="primary">Generate</Button>
            </div>
          </div>
        </section>

        <section className="spike__section" aria-labelledby="spike-player">
          <h2 id="spike-player" className="heading">Player</h2>
          <div className="spike__player">
            <div className="spike__screen">
              <video ref={videoRef} src={clipUrl} tabIndex={0} aria-label="Sample clip" loop playsInline preload="metadata" />
            </div>
            <PlayerBar videoRef={videoRef} />
          </div>
        </section>

        <section className="spike__section spike__section--wide" aria-labelledby="spike-more">
          <h2 id="spike-more" className="heading">More</h2>
          <Breadcrumbs>
            <Breadcrumb href="#">Films</Breadcrumb>
            <Breadcrumb href="#">Night crossing</Breadcrumb>
            <Breadcrumb>Scene S05</Breadcrumb>
          </Breadcrumbs>
          <Toolbar aria-label="Text tools">
            <Button variant="quiet" aria-label="Bold"><Bold size={16} aria-hidden /></Button>
            <Button variant="quiet" aria-label="Italic"><Italic size={16} aria-hidden /></Button>
            <Separator orientation="vertical" />
            <Button variant="quiet" aria-label="Link"><Link2 size={16} aria-hidden /></Button>
          </Toolbar>
          <Separator />
          <Table aria-label="Shots" selectionMode="single" defaultSelectedKeys={['s2']}>
            <TableHeader>
              <Column id="shot" isRowHeader>Shot</Column>
              <Column id="size">Size</Column>
              <Column id="dur">Duration</Column>
            </TableHeader>
            <TableBody>
              {SHOT_ROWS.map(([id, shot, size, dur]) => (
                <Row key={id} id={id}>
                  <Cell>{shot}</Cell>
                  <Cell>{size}</Cell>
                  <Cell>{dur}</Cell>
                </Row>
              ))}
            </TableBody>
          </Table>
          <Tree aria-label="Film outline" defaultExpandedKeys={['act1']}>
            <TreeItem id="act1" title="Act 1">
              <TreeItem id="s01" title="S01 · Arrival" />
              <TreeItem id="s02" title="S02 · Harbour" />
            </TreeItem>
            <TreeItem id="act2" title="Act 2">
              <TreeItem id="s03" title="S03 · Night crossing" />
            </TreeItem>
          </Tree>
          <DisclosureGroup>
            <Disclosure id="look">
              <DisclosureHeader>Look</DisclosureHeader>
              <DisclosurePanel>Cold, wet, low key.</DisclosurePanel>
            </Disclosure>
            <Disclosure id="sound">
              <DisclosureHeader>Sound</DisclosureHeader>
              <DisclosurePanel>Harbour ambience, distant bell.</DisclosurePanel>
            </Disclosure>
          </DisclosureGroup>
          <div className="spike__row">
            <NumberField label="Shots" defaultValue={4} minValue={1} maxValue={20} />
            <SearchField label="Find" placeholder="Search shots" />
          </div>
          <TextArea label="Notes" defaultValue="Keep the lantern in frame." />
          <Meter label="Budget used" value={64} />
          <DropZone aria-label="Reference files">
            <Text slot="label">Drop reference images here</Text>
            <FileTrigger acceptedFileTypes={['image/*']}>
              <Button variant="secondary">Choose files</Button>
            </FileTrigger>
          </DropZone>
          <TagGroup label="Moods" selectionMode="multiple" defaultSelectedKeys={['tense']}>
            <Tag id="tense">Tense</Tag>
            <Tag id="calm">Calm</Tag>
            <Tag id="wet">Wet</Tag>
          </TagGroup>
        </section>
      </div>
    </div>
  );
}
