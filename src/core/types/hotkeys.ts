export type HotkeyAction =
  | 'OPEN_LONG'
  | 'OPEN_SHORT'
  | 'CLOSE_ALL_POSITIONS'
  | 'TOGGLE_CHART_FOLLOW';

export interface HotkeyBinding {
  action: HotkeyAction;
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  label: string;
}

export interface HotkeySettings {
  enabled: boolean;
  chartAutoFollow: boolean;
  bindings: Record<HotkeyAction, HotkeyBinding>;
}

export const HOTKEY_ACTION_LABELS: Record<HotkeyAction, string> = {
  OPEN_LONG: 'Open LONG',
  OPEN_SHORT: 'Open SHORT',
  CLOSE_ALL_POSITIONS: 'Close all',
  TOGGLE_CHART_FOLLOW: 'Chart follow'
};

export const HOTKEY_ACTION_COPY: Record<HotkeyAction, string> = {
  OPEN_LONG: 'Paper long on selected coin',
  OPEN_SHORT: 'Paper short on selected coin',
  CLOSE_ALL_POSITIONS: 'Close every open paper position',
  TOGGLE_CHART_FOLLOW: 'Follow best live opportunity'
};

const MODIFIER_KEYS = new Set(['Alt', 'Control', 'Meta', 'Shift']);

const keyLabelFor = (key: string, code: string): string => {
  if (key === ' ') return 'Space';
  if (key.length === 1) return key.toUpperCase();
  if (key.startsWith('Arrow')) return key.replace('Arrow', '');
  if (key === 'Esc') return 'Escape';
  return key || code;
};

export const bindingToLabel = (binding: HotkeyBinding): string => {
  const modifiers = [
    binding.ctrlKey ? 'Ctrl' : '',
    binding.altKey ? 'Alt' : '',
    binding.shiftKey ? 'Shift' : '',
    binding.metaKey ? 'Meta' : ''
  ].filter(Boolean);
  return [...modifiers, keyLabelFor(binding.key, binding.code)].join('+');
};

export const createHotkeyBinding = (
  action: HotkeyAction,
  key: string,
  code: string,
  modifiers: Partial<Pick<HotkeyBinding, 'altKey' | 'ctrlKey' | 'shiftKey' | 'metaKey'>> = {}
): HotkeyBinding => {
  const binding: HotkeyBinding = {
    action,
    key,
    code,
    altKey: Boolean(modifiers.altKey),
    ctrlKey: Boolean(modifiers.ctrlKey),
    shiftKey: Boolean(modifiers.shiftKey),
    metaKey: Boolean(modifiers.metaKey),
    label: ''
  };
  return { ...binding, label: bindingToLabel(binding) };
};

export const eventToHotkeyBinding = (
  action: HotkeyAction,
  event: Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'shiftKey' | 'metaKey'>
): HotkeyBinding | undefined => {
  if (MODIFIER_KEYS.has(event.key)) return undefined;
  return createHotkeyBinding(action, event.key, event.code, {
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    shiftKey: event.shiftKey,
    metaKey: event.metaKey
  });
};

export const matchesHotkey = (
  event: Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'shiftKey' | 'metaKey'>,
  binding: HotkeyBinding
): boolean =>
  event.code === binding.code &&
  event.altKey === binding.altKey &&
  event.ctrlKey === binding.ctrlKey &&
  event.shiftKey === binding.shiftKey &&
  event.metaKey === binding.metaKey;
