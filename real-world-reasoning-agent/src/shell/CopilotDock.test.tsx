import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAtlas } from '@/state/store';
import { CopilotDock } from './CopilotDock';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sessionSpies = vi.hoisted(() => ({
  sendToCopilot: vi.fn(),
  abortCopilot: vi.fn(),
}));

vi.mock('@/ai/session', () => ({
  sendToCopilot: sessionSpies.sendToCopilot,
  abortCopilot: sessionSpies.abortCopilot,
}));

vi.mock('@/shell/useVoiceInput', () => ({
  useVoiceInput: () => ({ supported: false, state: 'idle', toggle: () => {} }),
}));

vi.mock('@/shell/RecipePicker', () => ({
  RecipePicker: () => null,
}));

beforeEach(() => {
  sessionSpies.sendToCopilot.mockReset();
  sessionSpies.abortCopilot.mockReset();
  useAtlas.setState({
    activeScenario: 'concierge',
    running: false,
    pendingPrompt: null,
  });
});

describe('CopilotDock replay prompt pre-fill', () => {
  it('pre-fills the composer from pendingPrompt without auto-submitting until clicked', async () => {
    useAtlas.setState({ pendingPrompt: 'Scout quiet cafes near Ferry Building' });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(<CopilotDock />);
    });

    const input = container.querySelector('input.copilot-dock__input') as HTMLInputElement | null;
    expect(input?.value).toBe('Scout quiet cafes near Ferry Building');
    expect(useAtlas.getState().pendingPrompt).toBeNull();
    expect(sessionSpies.sendToCopilot).not.toHaveBeenCalled();

    const sendBtn = container.querySelector('button.copilot-dock__send') as HTMLButtonElement | null;
    await act(async () => {
      sendBtn?.click();
    });

    expect(sessionSpies.sendToCopilot).toHaveBeenCalledTimes(1);
    expect(sessionSpies.sendToCopilot).toHaveBeenCalledWith('Scout quiet cafes near Ferry Building');

    await act(async () => root.unmount());
    container.remove();
  });
});
