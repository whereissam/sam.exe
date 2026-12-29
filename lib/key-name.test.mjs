import { expect, test } from 'bun:test';
import { keyName } from './key-name';

test('letters are read the same under a Chinese input method', () => {
  expect(keyName({ key: 'e', code: 'KeyE' })).toBe('e');
  expect(keyName({ key: 'E', code: 'KeyE' })).toBe('e');
  expect(keyName({ key: 'ㄍ', code: 'KeyE' })).toBe('e');
  expect(keyName({ key: 'Process', code: 'KeyW' })).toBe('w');
  expect(keyName({ key: '　', code: 'Space' })).toBe(' ');
  expect(keyName({ key: 'ㄅ', code: 'Digit1' })).toBe('1');
});
test('named keys and other latin layouts keep their own meaning', () => {
  expect(keyName({ key: 'ArrowUp', code: 'ArrowUp' })).toBe('arrowup');
  expect(keyName({ key: 'Shift', code: 'ShiftLeft' })).toBe('shift');
  expect(keyName({ key: 'z', code: 'KeyW' })).toBe('z');
});
