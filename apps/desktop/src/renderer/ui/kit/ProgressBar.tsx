'use client';
import {
  ProgressBar as AriaProgressBar,
  type ProgressBarProps as AriaProgressBarProps
} from 'react-aria-components/ProgressBar';
import {Label} from './Form';
import './ProgressBar.css';

export interface ProgressBarProps extends AriaProgressBarProps {
  label?: string;
  /** false hides the value text; with no `label` the bar is bare (A-U1-T08-1). Default true. */
  showValue?: boolean;
  tone?: 'default' | 'success';
  /** Fill colour override, a token string such as `var(--danger)`. */
  fillColor?: string;
  fillTestId?: string;
}

export function ProgressBar({label, showValue = true, tone = 'default', fillColor, fillTestId, ...props}: ProgressBarProps) {
  const bare = !label && !showValue;
  return (
    <AriaProgressBar
      {...props}
      data-bare={bare || undefined}
      data-tone={tone === 'default' ? undefined : tone}
      data-indeterminate={props.isIndeterminate || undefined}
      data-empty={(!props.isIndeterminate && (props.value ?? 0) <= (props.minValue ?? 0)) || undefined}
    >
      {({percentage, valueText, isIndeterminate}) => (
        <>
          {label ? <Label>{label}</Label> : null}
          {showValue ? <span className="value">{valueText}</span> : null}
          <div className="track inset">
            <div
              className="fill"
              data-testid={fillTestId}
              style={
                {
                  '--percent': (isIndeterminate ? 100 : percentage) + '%',
                  ...(fillColor !== undefined
                    ? {'--tint': fillColor, '--tint-900': `oklch(from ${fillColor} 35% c h)`}
                    : {})
                } as React.CSSProperties
              }
            />
          </div>
        </>
      )}
    </AriaProgressBar>
  );
}
