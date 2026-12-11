// Settings → About (V15-T01, A-V15-T01-1): version, MIT licence, third-party notices, the ffmpeg source offer and the
// data-honesty paragraph (12 §8). Not drawn in the handoff; built from the Settings section / `k-setup` rows.
import { SettingsSection } from './SettingsSection';
import { getKine } from '../kine';
import { Switch } from '../ui/kit';
import { Mono } from '../onboarding/SetupRow';
import { useKine } from '../store';

export const NOTICES_PATH = 'licenses/THIRD_PARTY_NOTICES.txt';
export const FFMPEG_SOURCE_URL = 'https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz';
export const FFMPEG_SOURCE_SHA256 = '1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433';

export interface AboutSectionProps {
  /** `app.snapshot.appVersion`; null until loaded. */
  version?: string | null;
  /** `owner/repo` of the public release page; null until Kine has a public release (GATE-PUBLIC). */
  releaseRepo?: string | null;
  /** Overrides the stored settings (tests); changes go to `onChange` instead of `settings.update`. */
  updates?: { check: boolean; beta: boolean };
  onChange?(patch: { 'updates.check'?: boolean; 'updates.channel'?: 'latest' | 'beta' }): void;
}

export function AboutSection({ version = null, releaseRepo = null, updates, onChange }: AboutSectionProps) {
  const stored = useKine((s) => s.app.settings);
  const check = updates?.check ?? stored?.['updates.check'] ?? true;
  const beta = updates?.beta ?? (stored?.['updates.channel'] ?? 'latest') === 'beta';
  const change =
    onChange ??
    ((patch: { 'updates.check'?: boolean; 'updates.channel'?: 'latest' | 'beta' }) => void getKine().command('settings.update', { patch }).catch(() => undefined));
  return (
    <SettingsSection name="about">
      <div className="k-setup">
        <div className="k-setup__row" data-about="version">
          <div className="k-setup__main">
            <div className="k-setup__title">Kine</div>
            <div className="k-setup__sub">{version !== null ? `Version ${version}` : 'Version unavailable'}</div>
          </div>
        </div>
        <div className="k-setup__row" data-about="updates">
          <div className="k-setup__main">
            <div className="k-setup__title">Updates</div>
            <div className="k-setup__sub">
              {releaseRepo === null
                ? 'Update checks start once Kine has a public release.'
                : 'Kine looks for a newer version when it starts and every 6 hours. It never downloads or installs anything by itself.'}
            </div>
            <div data-about-toggle="check">
              <Switch isSelected={check} onChange={(v) => change({ 'updates.check': v })}>
                Check for updates
              </Switch>
            </div>
            <div data-about-toggle="beta">
              <Switch isSelected={beta} isDisabled={!check} onChange={(v) => change({ 'updates.channel': v ? 'beta' : 'latest' })}>
                Include beta versions
              </Switch>
            </div>
          </div>
        </div>
        <div className="k-setup__row" data-about="license">
          <div className="k-setup__main">
            <div className="k-setup__title">Licence</div>
            <div className="k-setup__sub">Kine is open source under the MIT licence.</div>
          </div>
        </div>
        <div className="k-setup__row" data-about="notices">
          <div className="k-setup__main">
            <div className="k-setup__title">Third-party notices</div>
            <div className="k-setup__sub">
              The licences of the software Kine includes are in <Mono>{NOTICES_PATH}</Mono> in the app's resources folder.
            </div>
          </div>
        </div>
        <div className="k-setup__row" data-about="ffmpeg">
          <div className="k-setup__main">
            <div className="k-setup__title">FFmpeg</div>
            <div className="k-setup__sub">
              Kine bundles an unmodified FFmpeg built under the LGPL v2.1 or later. Source and build flags: <Mono>{FFMPEG_SOURCE_URL}</Mono> (SHA-256 <Mono>{FFMPEG_SOURCE_SHA256}</Mono>). The full offer, with the Windows build, is in <Mono>licenses/ffmpeg/SOURCE-OFFER.md</Mono>.
            </div>
          </div>
        </div>
        <div className="k-setup__row" data-about="data">
          <div className="k-setup__main">
            <div className="k-setup__title">Your data</div>
            <div className="k-setup__sub">
              Nothing reaches the Kine authors: there is no server, no telemetry and no crash upload. Your prompts and reference images, videos and audio go to the image and video providers you choose (BytePlus, Kling, MiniMax, OpenAI, Google). Your script, film context, shot specs and images go to Anthropic through your own Claude Code account. Sound searches go to Freesound with your own key. Those are the only places your work is sent.
            </div>
          </div>
        </div>
      </div>
    </SettingsSection>
  );
}
