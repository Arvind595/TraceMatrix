import {photoPlacement} from './photo-projection.js';

const sides = ['top', 'bottom'];

export function assignPhotoSides(files) {
  const assignments = files.map(({name}) => {
    if (/(?:^|[^a-z0-9])(?:bottom|back|b[._-]?cu)(?=[^a-z0-9]|$)/i.test(name)) return 'bottom';
    if (/(?:^|[^a-z0-9])(?:top|front|f[._-]?cu)(?=[^a-z0-9]|$)/i.test(name)) return 'top';
    return null;
  });
  const available = sides.filter(side => !assignments.includes(side));
  return assignments.map(side => side ?? available.shift() ?? 'top');
}

export function alignPhoto(template, [targetA, targetB], [sourceA, sourceB]) {
  const [sx, sy] = [sourceB[0] - sourceA[0], sourceB[1] - sourceA[1]];
  const [tx, ty] = [targetB[0] - targetA[0], targetB[1] - targetA[1]];
  const sourceLength = Math.hypot(sx, sy);
  const targetLength = Math.hypot(tx, ty);
  if (sourceLength < 0.01 || targetLength < 0.01) {
    throw new Error('Choose two distinct landmarks on each image.');
  }

  const scale = targetLength / sourceLength;
  const angle = Math.atan2(ty, tx) - Math.atan2(sy, sx);
  const width = template.width * scale;
  const height = template.height * scale;
  const x = template.x + template.width / 2 - sourceA[0];
  const y = template.y + template.height / 2 - sourceA[1];
  const rotation = (template.rotation ?? 0) + angle * 180 / Math.PI;
  return {
    ...template,
    placementOrigin:template.placementOrigin??photoPlacement(template),
    width,
    height,
    x: targetA[0] + scale * (x * Math.cos(angle) - y * Math.sin(angle)) - width / 2,
    y: targetA[1] + scale * (x * Math.sin(angle) + y * Math.cos(angle)) - height / 2,
    rotation: ((rotation % 360 + 540) % 360) - 180,
  };
}

