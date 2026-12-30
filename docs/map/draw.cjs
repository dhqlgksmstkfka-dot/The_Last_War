// 맵 초안 생성기. 사용: node docs/map/draw.cjs  → draft.svg, adjacency.json
const fs = require('fs');
const path = require('path');
const H = 900;
const X = [30, 230, 430, 630, 970, 1170, 1370, 1570];
const W = X[0] + X[X.length - 1];
// 열마다 위→아래 영토. 오른쪽 절반은 왼쪽을 180° 회전한 것 (양 진영 동일 조건)
// 세로 길이: 시작(S) < A < B·고수익
const cols = [
  { cuts: [170, 450, 730], ids: ['S1', 'S2'] },
  { cuts: [70, 370, 830], ids: ['A1', 'A2'] },
  { cuts: [0, 540, H], ids: ['B1', 'B2'] },
  { cuts: [0, 290, 610, H], ids: ['H1', 'H2', 'H3'] },
  { cuts: [0, 360, H], ids: ['B3', 'B4'] },
  { cuts: [70, 530, 830], ids: ['A3', 'A4'] },
  { cuts: [170, 450, 730], ids: ['S3', 'S4'] },
];
const kindOf = (id) => (id[0] === 'S' ? 'start' : id[0] === 'H' ? 'high' : 'normal');

// 인접: 같은 열의 위아래, 또는 옆 열과 경계선을 공유(길이 > 0)
const adj = Object.fromEntries(cols.flatMap((c) => c.ids.map((id) => [id, []])));
const link = (a, b) => { adj[a].push(b); adj[b].push(a); };
cols.forEach((c, i) => {
  c.ids.slice(1).forEach((id, k) => link(c.ids[k], id));
  const d = cols[i + 1];
  if (!d) return;
  c.ids.forEach((a, m) => d.ids.forEach((b, n) => {
    if (Math.min(c.cuts[m + 1], d.cuts[n + 1]) - Math.max(c.cuts[m], d.cuts[n]) > 0) link(a, b);
  }));
});

// 불규칙한 경계선: 인접한 두 영토가 같은 점들을 공유한다
const borders = X.map((x, i) => {
  const ys = new Set();
  [cols[i - 1], cols[i]].forEach((c) => c && c.cuts.forEach((y) => ys.add(y)));
  const sorted = [...ys].sort((a, b) => a - b);
  const pts = [];
  sorted.forEach((y, k) => {
    pts.push([x + ((y * 7 + i * 53) % 37) - 18, y]);
    const next = sorted[k + 1];
    if (next !== undefined) {
      pts.push([x + ((k + i) % 2 ? 24 : -22), y + (next - y) / 2]);
    }
  });
  return pts;
});
const at = (i, y) => borders[i].find((p) => p[1] === y);
const horizontal = (i, y) => {
  const a = at(i, y), b = at(i + 1, y);
  const { cuts } = cols[i];
  // 바깥 가장자리도 불규칙하게. 아랫변은 반대편 열의 윗변을 180° 돌린 모양
  const top = y === cuts[0];
  if (top || y === cuts[cuts.length - 1]) {
    const j = top ? i : cols.length - 1 - i;
    let bumps = [[0.3, ((j * 13) % 3 - 1) * 14 + 8], [0.68, j % 2 ? 18 : -20]];
    if (!top) bumps = bumps.map(([t, dy]) => [1 - t, -dy]).reverse();
    return [a, ...bumps.map(([t, dy]) => [a[0] + (b[0] - a[0]) * t, y + dy]), b];
  }
  return [a, [a[0] + (b[0] - a[0]) * 0.35, y - 18], [a[0] + (b[0] - a[0]) * 0.7, y + 16], b];
};
const side = (i, y0, y1) => borders[i].filter((p) => p[1] >= y0 && p[1] <= y1);

const nearHigh = (id) => adj[id].some((n) => kindOf(n) === 'high');
const style = {
  start: ['#d9d9d9', '시작 후보', '-'],
  normal: ['#cfe3b4', '일반', null],
  high: ['#f6cf6b', '고수익', 18],
};
let shapes = '', labels = '';
const geometry = {};
cols.forEach((c, i) => c.ids.forEach((id, m) => {
  const [y0, y1] = [c.cuts[m], c.cuts[m + 1]];
  const pts = [
    ...horizontal(i, y0),
    ...side(i + 1, y0, y1).slice(1),
    ...horizontal(i, y1).slice(0, -1).reverse(),
    ...side(i, y0, y1).slice(1, -1).reverse(),
  ];
  const kind = kindOf(id);
  geometry[id] = {
    points: pts.map((p) => p.map(Math.round).join(',')).join(' '),
    x: (X[i] + X[i + 1]) / 2,
    y: (y0 + y1) / 2,
  };
  const [fill, name] = style[kind];
  const req = kind === 'high' ? 18 : kind === 'normal' ? (nearHigh(id) ? 12 : 10) : null;
  const color = kind === 'normal' && req === 12 ? '#a9cf8a' : fill;
  shapes += `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${color}" stroke="#3d3d3d" stroke-width="4" stroke-linejoin="round"/>`;
  const cx = (X[i] + X[i + 1]) / 2, cy = (y0 + y1) / 2;
  labels += `<text x="${cx}" y="${cy - 16}" font-size="38" font-weight="700">${id}</text>`
    + `<text x="${cx}" y="${cy + 22}" font-size="24">${name}</text>`
    + (req ? `<text x="${cx}" y="${cy + 54}" font-size="24">공격력 ${req}</text>` : '');
}));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -80 ${W} 1060" font-family="'Noto Sans KR', sans-serif" text-anchor="middle" fill="#1d1d1d">
<rect x="0" y="-80" width="${W}" height="1060" fill="#ffffff"/>
<text x="230" y="-30" font-size="34" font-weight="700">◀ 연합국</text>
<text x="${W / 2}" y="-30" font-size="34" font-weight="700">세력전쟁 맵</text>
<text x="${W - 230}" y="-30" font-size="34" font-weight="700">추축국 ▶</text>
${shapes}${labels}
<text x="${W / 2}" y="950" font-size="26">선을 맞댄 영토끼리 인접 · 회색: 시작 후보 4 · 연두: 일반 8 (진한 것은 고수익 인접, 12) · 노랑: 고수익 3</text>
</svg>`;
fs.writeFileSync(path.join(__dirname, 'draft.svg'), svg);
fs.writeFileSync(path.join(__dirname, 'adjacency.json'), JSON.stringify(adj, null, 2) + '\n');
// 화면이 같은 모양을 쓰도록 좌표도 내보낸다
fs.writeFileSync(
  path.join(__dirname, '../../src/ui/mapGeometry.json'),
  JSON.stringify({ viewBox: `0 -30 ${W} 960`, territories: geometry }, null, 2) + '\n',
);
