// `?fixture=ui-kit-spike` (P0-T01): every kit component on Kine tokens, one canvas node and one video bar built from kit parts.
// Static data, no bridge calls. Spike only: no production screen imports ui/kit.
import { useState } from 'react';
import { ChevronLeft, ChevronRight, Ellipsis, Maximize, Moon, Play, Sun, Volume2 } from 'lucide-react';
import { Button } from '../Button';
import { Checkbox } from '../Checkbox';
import { ComboBox, ComboBoxItem } from '../ComboBox';
import { Dialog, DialogTrigger, Heading } from '../Dialog';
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
import './../theme.css';
import './UiKitSpike.css';

const TAKES = ['Take 1', 'Take 2', 'Take 3', 'Take 4'];
const SHOTS = ['Wide', 'Medium', 'Close-up'];

export default function UiKitSpike() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [open, setOpen] = useState(false);
  const setT = (t: 'dark' | 'light') => {
    document.documentElement.setAttribute('data-theme', t);
    setTheme(t);
  };
  if (document.documentElement.getAttribute('data-theme') === null) document.documentElement.setAttribute('data-theme', 'dark');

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
                      <p>Approving locks the scene text, characters, looks and location.</p>
                      <div className="spike__row">
                        <Button variant="secondary" onPress={close}>Cancel</Button>
                        <Button variant="primary" onPress={close}>Approve scene</Button>
                      </div>
                    </>
                  )}
                </Dialog>
              </Modal>
            </DialogTrigger>
          </div>
          <Select label="Model" defaultSelectedKey="veo">
            <SelectItem id="veo">Veo</SelectItem>
            <SelectItem id="kling">Kling</SelectItem>
            <SelectItem id="sora">Sora</SelectItem>
          </Select>
          <ComboBox label="Character" defaultInputValue="">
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
          <div className="spike__player">
            <div className="spike__screen" />
            <div className="spike__controls">
              <Button variant="quiet" aria-label="Play"><Play size={16} aria-hidden /></Button>
              <Button variant="quiet" aria-label="Back one frame"><ChevronLeft size={16} aria-hidden /></Button>
              <Button variant="quiet" aria-label="Forward one frame"><ChevronRight size={16} aria-hidden /></Button>
              <Slider aria-label="Scrubber" className="spike__scrub" defaultValue={30} minValue={0} maxValue={100} />
              <span className="spike__time caption">00:02 / 00:06</span>
              <Button variant="quiet" aria-label="Mute"><Volume2 size={16} aria-hidden /></Button>
              <Button variant="quiet" aria-label="Fullscreen"><Maximize size={16} aria-hidden /></Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
