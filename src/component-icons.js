import {catalogByKind,componentCatalog} from './component-catalog.js';

export const componentIconDirectory = 'deskely-electrical-symbols-svg';

export function componentIconURL(kind, style) {
  const {asset}=catalogByKind.get(kind)??{};
  if(!asset)return null;
  const standard=style==='iec'?'iec':'ansi';
  return new URL(`../${componentIconDirectory}/${standard}/${asset}.svg`,import.meta.url).href;
}

export const componentIconFiles = [
  'README.txt',
  ...['ansi','iec'].flatMap(standard=>[
    `${standard}/LICENSE.txt`,
    ...componentCatalog.map(({asset})=>`${standard}/${asset}.svg`),
  ]),
];
