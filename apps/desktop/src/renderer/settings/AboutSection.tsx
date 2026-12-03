// Settings → About (V15-T01, A-V15-T01-1): version, MIT licence, third-party notices, the ffmpeg source offer and the
// data-honesty paragraph (12 §8). Not drawn in the handoff; built from the Settings `k-section` / `k-setup` rows.
import { Mono } from '../onboarding/SetupRow';

export const NOTICES_PATH = 'licenses/THIRD_PARTY_NOTICES.txt';
export const FFMPEG_SOURCE_URL = 'https://ffmpeg.org/releases/ffmpeg-9.1.tar.xz';
export const FFMPEG_SOURCE_SHA256 = '1a4d394ae63d190a526cd052eb4415c156b5c5e2df37efab41a7de0b8fde2433';

export interface AboutSectionProps {
  /** `app.snapshot.appVersion`; null until loaded. */
  version?: string | null;
}

export function AboutSection({ version = null }: AboutSectionProps) {
  return (
    <section className="k-section" data-settings-section="about">
      <div className="k-setup">
        <div className="k-setup__row" data-about="version">
          <div className="k-setup__main">
            <div className="k-setup__title">Kine</div>
            <div className="k-setup__sub">{version !== null ? `Version ${version}` : 'Version unavailable'}</div>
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
              Nothing reaches the Kine authors: there is no server, no telemetry and no crash upload. Your prompts and reference images, videos and audio go to the image and video providers you choose (BytePlus, Kling, MiniMax, OpenAI, Google). Your script, film context, shot specs and images go to Anthropic through your own Claude Code account. Those are the only places your work is sent.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
