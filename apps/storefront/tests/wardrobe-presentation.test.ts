import test from 'node:test';
import assert from 'node:assert/strict';
import { wardrobePresentation } from '../src/lib/wardrobe-presentation.ts';

test('three resting garments remain visible on narrow and tall phone canvases', () => {
  for (const width of [320, 390]) {
    for (const height of [620, 760]) {
      for (const offset of [-1, 0, 1]) {
        const pose = wardrobePresentation({ width, height, offset, selected: offset === 0 });
        assert.ok(pose.left - pose.width / 2 >= 0, `${width}×${height}: left neighbour is clipped`);
        assert.ok(pose.left + pose.width / 2 <= width, `${width}×${height}: right neighbour is clipped`);
        assert.ok(pose.top + pose.height / 2 < height * .78, 'garment hem must stay above browsing controls');
      }
    }
  }
});

test('focus fits the complete garment while its canvas dimensions stay unchanged', () => {
  for (const width of [320, 390, 768, 1440]) {
    const pose = wardrobePresentation({ width, height: 760, offset: 0, selected: true, focused: true });
    assert.ok(pose.left - pose.fullWidth / 2 >= 0, 'focus must retain the left sleeve');
    assert.ok(pose.left + pose.fullWidth / 2 <= width, 'focus must retain the right sleeve');
    assert.ok(pose.top - pose.height / 2 >= 0);
    assert.ok(pose.top + pose.height / 2 <= 760);
  }
});

test('hover opens the chosen hanger without moving it to the centre slot', () => {
  const base = { width: 1440, height: 900, offset: 2, selected: false };
  const resting = wardrobePresentation(base);
  const preview = wardrobePresentation({ ...base, preview: true, previewOffset: 2 });
  assert.ok(resting.turn > Math.PI / 3, 'resting clothes should hang side-on');
  assert.equal(preview.turn, 0);
  assert.ok(preview.left > 1440 / 2, 'hover must preserve the hovered garment’s right-hand slot');
  assert.ok(preview.width > resting.width, 'the hit area follows the visible front as it turns');
});
