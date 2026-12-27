// Figuren der App: coach, run, swim, bike, gym, yoga, race. Boden bei y = 97.
// Klassen f-* sind die beweglichen Teile, bewegt werden sie nur in Elementen mit der Klasse live (CSS in style.css).
function mascotSVG(kind, size) {
  const L = '#ee9d7e', M = '#dd7b57', D = '#b8573a', F = '#c66844'; // oben, Fläche, unten, hintere Gliedmaßen
  const INK = '#2b1a14', NAVY = '#1d3540', SHOE = '#e6eff3', BLUE = '#2f8fd0', GOLD = '#ffcb52';
  const r = (x, y, w, h, c, rx = 1.5, o = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}" ${o}/>`;
  const line = (d, c, w, o = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${o}/>`;
  const at = (x, y, a, inner, cls = '') => `<g transform="translate(${x} ${y}) rotate(${a})">${cls ? `<g class="${cls}">${inner}</g>` : inner}</g>`;
  const shadow = (rx, cx = 60) => `<ellipse cx="${cx}" cy="98" rx="${rx}" ry="3.6" fill="#001a24" opacity=".22"/>`;
  const body = (x, y, w, h) => r(x, y, w, h, D, 3) + r(x, y, w, h - 5, L, 3) + r(x, y + 4, w, h - 9, M, 0);
  const eyes = (a, b, y, h = 11) => `<g class="f-b">${r(a, y, 6, h, INK, 1)}${r(b, y, 6, h, INK, 1)}</g>`;
  const stand = (x, y, a, c = M) => at(x, y, a, r(-5.5, -4, 11, 93 - y, c, 0) + `<path d="M-8.500 ${94 - y}V${91 - y}q0-5 5-5h7q5 0 5 5v3Z" fill="${SHOE}"\/>` + r(-9, 93.5 - y, 18, 3.5, BLUE, 1.2));
  const step = (x, y, kx, ky, fx, fy, a, c, cls) => at(x, y, 0, line(`M0 0L${kx} ${ky}L${fx} ${fy}`, c, 10.5, 'stroke-linejoin="round"') + at(fx, fy, a, `<path d="M-6.500 -4H4Q12.500 -2.500 12.500 3H-6.500Z" fill="${SHOE}"\/>` + r(-7, 2.5, 20, 3.2, BLUE, 1.2)), cls);
  const band = (x, y, w) => r(x - 1, y, w + 2, 8, '#fff', 1.5) + r(x - 1, y + 2.8, w + 2, 2.4, BLUE, 0);
  const G = {
    coach: () => shadow(34, 56)
      + stand(43, 72, 4) + stand(70, 72, -4)
      + at(31, 56, -42, r(-4.5, -27, 9, 31, M) + r(-4.5, -27, 9, 6, L, 1.5), 'f-l')
      + body(27, 31, 59, 44)
      + `<path d="M26 37V31Q28 14 47 14H66Q85 14 87 31V37Z" fill="${BLUE}"/><path d="M45 37V25Q46 18 56.500 18Q67 18 68 25V37Z" fill="#fff"/><path d="M26 33.500H100Q104 33.500 104 37.500V39H26Z" fill="#1f6aa3"/><circle cx="56.500" cy="14" r="2.600" fill="#1f6aa3"/>`
      + `<path d="M56.500 21l1.700 3.500 3.800.500-2.800 2.700.700 3.800-3.400-1.800-3.400 1.800.700-3.800-2.800-2.700 3.800-.500Z" fill="${GOLD}"/>`
      + eyes(46, 64, 42)
      + line('M28.500 50L50 63M84.500 50L60 63', NAVY, 2.8)
      + r(56, 60.5, 15, 7, '#cfdbe1', 1.5) + `<circle cx="54" cy="66.500" r="7" fill="#eef4f6"/><circle cx="54" cy="66.500" r="3" fill="${NAVY}"/><path d="M60 60.500h4v3.500h-4z" fill="${NAVY}"/>`
      + at(83, 62, 6, r(-3, -4.5, 16, 9, F))
      + at(101, 63, 9, r(-14, -20, 28, 39, '#8a5a34', 2.5) + r(-11, -15, 22, 31, '#fff', 1) + r(-6, -23, 12, 6.5, '#a9bac2', 1.5)
        + line('M-7.500 -8.500l1.800 2 3-3.600M-7.500 -.500l1.800 2 3-3.600', '#3c9a4c', 2, 'stroke-linecap="round" stroke-linejoin="round"') + line('M1 -8.500H8M1 -.500H8M-7.500 7.500H8', '#9db1ba', 2, 'stroke-linecap="round"') + r(-17, 5, 9, 9, L, 2)),

    run: () => shadow(31)
      + line('M3 46H17M0 58H12M6 70H18', '#8fd3ea', 3, 'stroke-linecap="round" opacity=".85"')
      + `<g transform="rotate(6 60 60)">`
      + step(50, 66, -5, 13, -21, 16, 62, F, 'f-l')
      + at(33, 53, 24, r(-16, -4.5, 20, 9, M), 'f-l')
      + `<path d="M31 35L17 29L20 36L15 42L31 41Z" fill="#fff"/><path d="M31 37L19 34L21 38L31 39.5Z" fill="${BLUE}"/>`
      + step(70, 66, 14, 10, 17, 22, -14, M, 'f-r')
      + body(30, 26, 60, 44) + band(30, 33, 60) + eyes(58, 76, 44)
      + r(45, 56.5, 25, 11.5, '#fff', 1.5) + `<text x="57.5" y="66" style="font:700 11px 'Barlow Condensed',Arial,sans-serif;fill:${INK};text-anchor:middle">27</text>`
      + at(87, 53, -34, r(-3, -4.5, 20, 9, M), 'f-r') + '</g>',

    swim: () => `<g transform="rotate(-5 60 60)">`
      + at(38, 66, 14, r(-25, -4.5, 28, 9, F), 'f-k') + at(40, 58, 24, r(-25, -4.5, 28, 9, M), 'f-k')
      + at(82, 46, 52, r(-5, -37, 10, 40, M), 'f-c')
      + body(36, 32, 58, 48)
      + `<path d="M35 47V40Q35 28 47 28H83Q95 28 95 40V47Z" fill="${GOLD}"/><path d="M35 47h60v-3.5h-60z" fill="#e5a92c"/>`
      + r(35, 53, 60, 3.5, NAVY, 0)
      + r(57, 49, 16, 13, NAVY, 3) + r(77, 49, 16, 13, NAVY, 3) + r(59.5, 51.5, 11, 8, '#c4eefa', 1.5) + r(79.5, 51.5, 11, 8, '#c4eefa', 1.5)
      + r(65, 52, 4, 7, INK, 1) + r(85, 52, 4, 7, INK, 1) + '</g>'
      + `<path d="M1 72q7-7 14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t16 0Q112 97 60 97Q8 97 1 72Z" fill="#3fb2da" opacity=".88"/>`
      + line('M1 72q7-7 14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t14.5 0t16 0', '#e6f8fd', 3, 'stroke-linecap="round" stroke-linejoin="round"')
      + line('M26 83q6-5 12 0t12 0t12 0M66 90q5-4 10 0t10 0', '#e6f8fd', 2, 'stroke-linecap="round" opacity=".6"')
      + `<g fill="#a9e2f4"><circle cx="8" cy="54" r="3"/><circle cx="16" cy="44" r="2.2"/><circle cx="113" cy="52" r="2.6"/><circle cx="107" cy="60" r="2"/></g>`,

    bike: () => {
      const wheel = x => `<circle cx="${x}" cy="80" r="15.5" fill="none" stroke="${NAVY}" stroke-width="5"/><circle cx="${x}" cy="80" r="12.6" fill="none" stroke="#d7e6ec" stroke-width="1.8"/>`
        + at(x, 80, 0, line('M-12 0H12M0-12V12M-8.5-8.5L8.5 8.5M-8.5 8.5L8.5-8.5', '#d7e6ec', 1.1), 'f-w') + `<circle cx="${x}" cy="80" r="3" fill="${NAVY}"/>`;
      const fr = 'M26 80H57L49 58ZM49 60L83 57L57 80M96 80L82 50';
      return shadow(46) + wheel(26) + wheel(96)
        + step(50, 50, 18, 7, 9, 20, 0, F, 'f-p')
        + line(fr, NAVY, 7, 'stroke-linejoin="round" stroke-linecap="round"') + line(fr, GOLD, 3.6, 'stroke-linejoin="round" stroke-linecap="round"')
        + line('M82 50L80 44H92', NAVY, 4.5, 'stroke-linejoin="round" stroke-linecap="round"')
        + r(39, 53, 19, 5, NAVY, 2.5) + `<circle cx="57" cy="80" r="5" fill="${NAVY}"/><circle cx="57" cy="80" r="2" fill="#d7e6ec"/>`
        + step(52, 48, 15, 15, 5, 35, 4, M, 'f-q')
        + '<g transform="rotate(7 56 36)">' + body(29, 13, 55, 41) + eyes(52, 68, 30, 10)
        + `<path d="M26 27V22Q28 5 48 5H68Q86 5 88 22V27Z" fill="${BLUE}"/><path d="M26 27H93V23.5H26Z" fill="#1f6aa3"/>`
        + line('M42 9L38 20M56 8L55 20M70 9L73 20', '#fff', 3.4, 'stroke-linecap="round"') + '</g>'
        + at(79, 47, -8, r(-3, -4, 16, 8, L));
    },

    gym: () => shadow(32)
      + stand(45, 72, 7) + stand(75, 72, -7)
      + `<g class="f-u">` + r(31, 14, 8.5, 28, M) + r(80.5, 14, 8.5, 28, M)
      + r(3, 12.5, 114, 4.5, '#c9d6dc', 2) + r(3, 15, 114, 2, '#93a7b0', 1)
      + [[9, 1, 8, 28, NAVY], [18, 5, 5, 20, BLUE], [103, 1, 8, 28, NAVY], [97, 5, 5, 20, BLUE]].map(p => r(...p, 2)).join('')
      + r(28, 11, 11.5, 8, L, 2) + r(80.5, 11, 11.5, 8, L, 2) + '</g>'
      + body(31, 34, 58, 42) + band(31, 40, 58) + eyes(48, 66, 53)
      + `<path d="M96 42q5 7 0 9.500q-5-2.500 0-9.500Z" fill="#a9e2f4"/>`,

    yoga: () => r(8, 92, 104, 6, '#8b67c9', 3) + r(8, 95, 104, 3, '#6d4cab', 1.5)
      + line('M37 58L27 38L56 14', M, 9, 'stroke-linejoin="round"') + line('M83 58L93 38L64 14', M, 9, 'stroke-linejoin="round"')
      + r(54, 5, 6, 16, L) + r(60, 5, 6, 16, M)
      + body(33, 38, 54, 46)
      + band(33, 43, 54) + line('M44 61q4.500 5 9 0M67 61q4.500 5 9 0', INK, 3, 'stroke-linecap="round"')
      + r(17, 80, 50, 11, F, 3) + r(53, 82, 50, 10, M, 3) + r(17, 80, 11, 11, SHOE, 3) + r(92, 82, 11, 10, SHOE, 3),

    race: () => shadow(32)
      + [[8, 30, GOLD, 20], [18, 12, BLUE, 50], [36, 6, '#7ccf8a', 10], [84, 4, GOLD, 35], [104, 14, '#e87aa8', 15], [112, 36, BLUE, 60], [6, 56, '#e87aa8', 40], [113, 60, '#7ccf8a', 25]].map(([x, y, c, a]) => at(x, y, a, r(-2.5, -2.5, 5, 5, c, .8))).join('')
      + stand(45, 71, 9) + stand(75, 71, -9)
      + `<g class="f-u">` + at(34, 48, -28, r(-5, -28, 10, 34, M)) + at(86, 48, 28, r(-5, -28, 10, 34, M)) + '</g>'
      + body(30, 29, 60, 46) + band(30, 35, 60)
      + line('M45 54l4.500-6l4.500 6M66 54l4.500-6l4.500 6', INK, 3.4, 'stroke-linejoin="round" stroke-linecap="round"')
      + line('M46 58L60 66L74 58', BLUE, 4) + `<circle cx="60" cy="67" r="7.500" fill="#d99a1c"/><circle cx="60" cy="66.500" r="6" fill="${GOLD}"/>`
      + `<path d="M60 62l1.400 3 3.200.4-2.400 2.200.700 3.200-2.900-1.600-2.900 1.600.700-3.200-2.400-2.200 3.200-.4Z" fill="#d99a1c"/>`
  };
  const name = { coach: 'Trainer', run: 'Läufer', swim: 'Schwimmer', bike: 'Radfahrer', gym: 'Gewichtheber', yoga: 'Yoga', race: 'Zieleinlauf' };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 0 126 103"${size ? ` width="${size}"` : ''} role="img" aria-label="${name[kind] || ''}">${(G[kind] || G.run)()}</svg>`;
}
