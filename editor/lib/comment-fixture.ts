/** A comment for the tests: a frame of a case study with one mark of every kind. */
import type { Comment, Described, Draft, Frame } from './comment-schema.ts';

export const picture: Described = {
  selector: 'div.panel.panel-image:nth-of-type(3) > div.panel-content > picture.artwork > img',
  tag: 'img',
  classes: [],
  name: 'the picture in panel 1',
  box: [100, 200, 400, 300],
  units: [50, 100, 200, 150],
  whole: [60, 200, 480, 300],
  within: ['picture.artwork', 'div.panel-content', 'div.panel.panel-image'],
  attributes: { alt: 'A view', file: '/media/projects/one/images/a.webp' },
  styles: { position: 'absolute' },
  source: { rule: 'panel', index: 0 },
};

export const heading: Described = {
  selector: 'header.case-header > h1',
  tag: 'h1',
  classes: [],
  name: 'the heading',
  text: 'One',
  box: [20, 40, 600, 120],
  within: ['header.case-header'],
  styles: { font: '312 120px/110px "Space Grotesk"', color: 'rgb(234, 255, 0)' },
  source: { rule: 'title' },
};

export const frame: Frame = {
  path: '/one/',
  query: '',
  title: 'One — Nando Correa',
  space: 'desktop',
  window: [1000, 800],
  scroll: 500,
  scrollMax: 4000,
  ratio: 2,
  canvas: { selector: 'article.composition', left: 0, top: -500, unit: 2 },
  seconds: 12.4,
  state: { 'data-audio': 'on' },
  scenes: [{ name: 'wash', state: 'running', backend: 'webgpu', drawing: false }],
  playing: [],
  pointer: { at: [300, 300], over: picture },
  inWindow: [
    {
      name: 'panel 1, a picture',
      selector: 'div.panel.panel-image:nth-of-type(3)',
      box: [100, 200, 400, 300],
      units: [50, 100, 200, 150],
      shown: 1,
      source: { rule: 'panel', index: 0 },
    },
  ],
};

export const draft: Draft = {
  frame,
  marks: [
    { kind: 'element', id: 'a', text: 'Make it larger.', element: picture },
    { kind: 'note', id: 'b', text: 'Too slow to come in.', at: [300, 350], over: picture },
    {
      kind: 'arrow',
      id: 'c',
      text: 'Up here.',
      from: [300, 400],
      to: [200, 100],
      fromOver: picture,
      toOver: heading,
    },
    { kind: 'box', id: 'd', text: '', box: [80, 180, 440, 340], holds: [picture], over: [] },
    {
      kind: 'pen',
      id: 'e',
      text: 'This.',
      strokes: [
        [
          [10, 10],
          [60, 10],
          [60, 60],
          [10, 60],
          [10, 12],
        ],
      ],
      over: [heading],
    },
  ],
};

export const comment: Comment = {
  ...draft,
  id: 4,
  status: 'open',
  made: '2026-12-22T19:16:00.000Z',
  thread: [],
};
