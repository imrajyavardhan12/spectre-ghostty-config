import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getOptionById } from '@/data/ghostty-options';
import { PREVIEWED_SETTING_IDS } from '@/lib/ghostty/preview-support';
import { SettingWrapper } from './SettingWrapper';

const renderSetting = (id: string, isModified: boolean) =>
  render(
    <SettingWrapper id={id} name={id} description="What it does." isModified={isModified} onReset={() => undefined}>
      <input id={id} />
    </SettingWrapper>
  );

describe('SettingWrapper preview labels', () => {
  it.each([false, true])('marks a setting the preview shows (configured: %s)', (isModified) => {
    renderSetting('font-size', isModified);
    expect(screen.getByText('In preview')).toBeInTheDocument();
    expect(screen.queryByText('Not in preview')).toBeNull();
  });

  it('says a setting is not in the preview once it is configured, and not before', () => {
    const { unmount } = renderSetting('scrollback-limit-bytes', false);
    expect(screen.queryByText(/in preview/i)).toBeNull();
    unmount();

    renderSetting('scrollback-limit-bytes', true);
    expect(screen.getByText('Not in preview')).toBeInTheDocument();
  });

  it('says how much of a setting the preview shows', () => {
    renderSetting('palette-generate', false);
    expect(screen.getByText(/What it does\. It needs a theme or a palette color to start from\./)).toBeInTheDocument();
  });

  it('knows every setting it marks', () => {
    expect(PREVIEWED_SETTING_IDS.filter((id) => !getOptionById(id))).toEqual([]);
  });
});
