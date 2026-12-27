"use strict";
/* Every illustration is drawn here as SVG, so nothing is downloaded and it stays sharp at any size. */
(root => {
  const {MONTHS, esc} = root.Core;
  const QUARTER = ["#12a594", "#e39a16", "#d64f88", "#6673d9"];
  const SKY = {
    dawn:  {sky: ["#6b86bd","#efa9ad","#ffd9a3"], sea: ["#62b9c0","#13717f"], hill: ["#8d94b8","#6d7fa4"], orb: "#fff0bd", cloud: "#ffe4dc"},
    day:   {sky: ["#53b7df","#9edbe6","#e3f4df"], sea: ["#45c8c8","#0b7890"], hill: ["#8cc4c2","#69aaae"], orb: "#fff3a6", cloud: "#ffffff"},
    dusk:  {sky: ["#33285f","#c5547f","#ffb366"], sea: ["#5d819f","#0b4866"], hill: ["#8d527c","#653f70"], orb: "#ffd77e", cloud: "#f49aa0"},
    night: {sky: ["#07142f","#15375c","#2d6380"], sea: ["#1d5d78","#072b44"], hill: ["#23506d","#183e5c"], orb: "#f6f0cf", cloud: "#3b6685"}
  };
  const timeOfDay = (hour = new Date().getHours()) =>
    hour < 5 ? "night" : hour < 9 ? "dawn" : hour < 16 ? "day" : hour < 19 ? "dusk" : "night";

  const p = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const line = (d, color, width) => p(d, "none", `stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`);
  const at = (x, y, scale, body) => `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;
  const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

  function palm(x, y, s = 1, flip = false) {
    const body = line("M0 0Q7-19 2-41", "#9b633d", 6) + line("M1-3Q6-19 2-37", "#c58a54", 2) +
      p("M2-42Q-17-54-30-31Q-14-40 2-39Z", "#176f52") + p("M2-42Q24-53 34-28Q17-38 2-39Z", "#176f52") +
      p("M2-42Q-7-66-28-60Q-11-55 2-39Z", "#31a568") + p("M2-42Q14-67 31-55Q14-54 2-39Z", "#46bb72") +
      p("M1-42Q-9-28-13-17Q4-27 4-40Z", "#31a568") + dot(0, -38, 3.4, "#714326") + dot(6, -37, 3, "#714326");
    return `<g transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})">${body}</g>`;
  }

  const tree = (x, y, s = 1) => at(x, y, s, line("M0 0V-13", "#8b5a38", 4) + dot(-6, -17, 9, "#207e57") + dot(6, -18, 10, "#2d9860") + dot(0, -26, 10, "#52ba72"));

  function house(x, y, s = 1, roof = "#e7663f") {
    return at(x, y, s, p("M-20 0V-25H10V0Z", "#f6d79a") + p("M10 0V-25L22-30V-6Z", "#cfa268") +
      p("M-26-23L-7-45L17-23Z", roof) + p("M-7-45L8-48L29-29L17-23Z", "#9c3f35") +
      p("M-12 0V-14H-4V0Z", "#684331") + p("M0-18H6V-11H0Z", "#ffe98f"));
  }

  function star(x, y, r, fill) {
    const points = Array.from({length: 10}, (_, i) => {
      const a = i * Math.PI / 5 - Math.PI / 2, radius = i % 2 ? r * .45 : r;
      return `${(x + Math.cos(a) * radius).toFixed(1)},${(y + Math.sin(a) * radius).toFixed(1)}`;
    });
    return `<polygon points="${points.join(" ")}" fill="${fill}"/>`;
  }

  const LANDMARKS = [
    // January, organize my life: a bahay kubo
    () => line("M-18 0V-22M16 0V-22M0 4V-18", "#74482f", 5) + p("M-26-17V-43H14V-13Z", "#e2b271") +
      p("M14-13V-43L26-48V-20Z", "#b9824d") + line("M-18-40V-19M-10-40V-17M6-40V-15", "#cf9a5b", 2) +
      p("M-36-40L-12-72L24-37Z", "#d99a3d") + p("M-12-72L11-75L36-46L24-37Z", "#a96b2f") +
      line("M-12-66L-25-45M-10-64L-8-43M-7-64L11-41", "#efbd65", 2) + p("M-7-35H5V-25H-7Z", "#684331") + line("M-3-14L-10 8M4-13L-2 8M-6-8L2-7M-8-1L0 0", "#74482f", 2),
    // February, build discipline: a training trail
    () => p("M-43 5Q-24-28-5-76Q0-82 7-74Q25-30 44 5Q0 18-43 5Z", "#4e9a78") + p("M0-79Q4-78 7-74Q25-30 44 5Q26 12 8 12Q18-32 0-79Z", "#317762") +
      line("M-8 10L17-8L-13-26L11-44L0-72", "#f4d9a0", 4) + line("M0-76V-99", "#fff", 3) + p("M1-99L22-92L1-85Z", "#f25f5c"),
    // March, deliver results: something being built
    () => p("M-28 4V-38L4-35V7Z", "#ecd7b1") + p("M4 7V-35L22-42V-2Z", "#b99870") + p("M-28-38L-10-45L22-42L4-35Z", "#f8ead0") +
      line("M-20-27L-3-25M-20-15L-3-13", "#3b7f91", 6) + line("M27 3V-88M38-88H-34M27-100V-88L-14-88M27-100L38-88", "#f2b632", 5) + line("M-22-86V-62", "#45545c", 2) + p("M-31-63H-13V-51H-31Z", "#e7663f"),
    // April, launch: a rocket
    () => p("M-27 6L-18-5H22L30 6Z", "#506977") + line("M21-5V-65M21-58H8M21-35H8", "#8aa0a9", 4) +
      p("M-12-16C-16-52-10-76 1-92C12-76 18-52 14-16Z", "#fff3df") + p("M1-92C12-76 18-52 14-16H5Q9-62 1-92Z", "#d8c7b8") +
      p("M1-92C-5-84-9-76-11-68H13C11-76 7-84 1-92Z", "#f25f5c") + p("M-12-36L-25-10L-11-16ZM14-36L26-10L12-16Z", "#f25f5c") + dot(1, -53, 8, "#1c6780") + dot(-1, -55, 4, "#8ee0e4") + p("M-7-16H9L1 4Z", "#ffc43d"),
    // May, monetize: a market
    () => p("M-26 4V-36H20V4Z", "#c98a51") + p("M-34-34L-26-60H20L29-34Z", "#fff1d3") +
      p("M-34-34L-26-60H-17L-22-34ZM-9-34L-7-60H3L4-34ZM17-34L12-60H20L29-34Z", "#e74c6f") + p("M-30-13H25V4H-30Z", "#8b5535") +
      [-20,-10,0,10,18].map((x, i) => dot(x, -16, 6, ["#ffc43d","#ef6f4f","#77b255"][i % 3])).join("") + dot(27, -66, 14, "#ffd054") + dot(27, -66, 10, "#eeb129") + star(27, -66, 7, "#fff3b8"),
    // June, secure stability: a stone fort
    () => p("M-34 5V-30H26V5Z", "#c9b99d") + p("M-40 5V-45H-20V6Z", "#e5d6b8") + p("M12 6V-56H34V4Z", "#e5d6b8") + p("M26 5V-56H34V4Z", "#a99b84") +
      p("M-42-45V-54H-36V-50H-33V-54H-27V-50H-24V-54H-18V-45ZM10-56V-65H16V-61H20V-65H26V-61H30V-65H36V-56Z", "#a99b84") + p("M-12 5V-10Q-4-22 4-10V5Z", "#594b42") + line("M22-65V-87", "#fff", 3) + p("M23-87L42-81L23-75Z", "#12a594"),
    // July, level up: rice terraces
    () => [[0,46,16],[-14,39,14],[-27,31,12],[-39,22,10],[-50,13,8]].map(([y, rx, ry], i) =>
      p(`M${-rx} ${y}V${y - 10}H${rx}V${y}A${rx} ${ry} 0 0 1 ${-rx} ${y}Z`, "#8a6a3f") +
      `<ellipse cy="${y - 10}" rx="${rx}" ry="${ry}" fill="${["#2f8f57","#43a862","#5cbe69","#82cf6c","#b5e074"][i]}"/>`).join("") + house(0, -58, .5),
    // August, expand: a lighthouse
    () => p("M-19 5L-11-66H13L20 5Z", "#fff4e1") + p("M5 5V-66H13L20 5Z", "#d9c9b6") + p("M-13-45H15L17-30H-15ZM-18-8H18L20 5H-19Z", "#e85b56") +
      p("M12-80L62-94V-60L12-71Z", "#fff3a6", 'opacity=".4"') + p("M-11-66V-82H13V-66Z", "#294e5c") + p("M-7-69V-79H9V-69Z", "#ffe680") + p("M-16-82L1-98L18-82Z", "#e85b56") + p("M-5 5V-10Q1-17 7-10V5Z", "#594b42"),
    // September, optimize: a windmill
    () => p("M-20 5L-12-52H12L20 5Z", "#f3e3c7") + p("M4 5V-52H12L20 5Z", "#cdb99b") + p("M-16-50L0-70L16-50Z", "#2f6f8f") + p("M-6 5V-12Q0-19 6-12V5Z", "#684331") +
      at(0, -52, 1, `<g class="spin">${[0,90,180,270].map(a => `<g transform="rotate(${a})">${line("M0 0V-39", "#7a5038", 3) + p("M2-9H13V-38H2Z", "#fff8e8")}</g>`).join("")}<circle r="40" fill="none"/></g>`) + dot(0, -52, 5, "#7a5038"),
    // October, accelerate: a perfect-cone volcano
    () => p("M-56 6C-24-12-17-54-9-79H9C17-54 24-12 56 6Q0 20-56 6Z", "#5f6f83") + p("M0-79H9C17-54 24-12 56 6Q32 13 12 14C14-24 10-56 0-79Z", "#465668") +
      p("M-9-79H9L13-63L6-68L2-55L-4-67L-13-63Z", "#ff8d4d") + dot(3, -91, 9, "#f2d3cf") + dot(14, -103, 12, "#f6e4df") + dot(32, -109, 8, "#f6e4df"),
    // November, enjoy the progress: hammock and parasol
    () => palm(-31, 4, 1.15) + palm(29, 0, 1.25, true) + line("M-25-25Q-2 4 21-27", "#f2b632", 7) + line("M-20-19Q-2 2 16-21", "#e85b56", 3) +
      at(6, 14, .7, line("M0 0V-32", "#fff", 3) + p("M-24-28Q0-58 24-28Z", "#d64f88") + p("M-8-28Q0-56 8-28Z", "#ffe3ee")),
    // December, close strong: a tree with a parol
    () => p("M-6 7V-8H6V7Z", "#74482f") + p("M-34-6L0-46L34-6Z", "#176f52") + p("M-28-26L0-63L28-26Z", "#23895c") + p("M-21-46L0-77L21-46Z", "#35a56a") +
      [[-19,-14,"#ffd054"],[2,-19,"#f25f5c"],[20,-12,"#7bdff2"],[-10,-36,"#7bdff2"],[12,-35,"#ffd054"],[0,-53,"#f25f5c"]].map(([x, y, c]) => dot(x, y, 3.6, c)).join("") +
      dot(0, -84, 16, "#ffe680") + star(0, -84, 19, "#f25f5c") + star(0, -84, 10, "#fff3a6") + line("M-5-70L-8-61M5-70L8-61", "#ffd054", 2)
  ];

  /* An island is 160 wide with its ground centred on 0,0. It gets greener as progress grows. */
  function island(index, progress = 0) {
    const grown = n => progress >= n;
    return `<ellipse cy="17" rx="93" ry="37" fill="#b9f3e8" opacity=".2"/><ellipse cy="14" rx="86" ry="33" fill="#b9f3e8" opacity=".4"/>` +
      p("M-78 4C-78-16-42-28 2-28C48-28 80-14 78 6C76 27 42 38-2 38C-46 38-78 25-78 4Z", "#e5bd7c") +
      p("M-78 2C-78-18-42-30 2-30C48-30 80-16 78 4C76 22 42 32-2 32C-46 32-78 20-78 2Z", "#fbe2a6") +
      p("M-64 1C-65-16-34-26 3-26C41-26 67-14 64 3C62 17 34 24-3 24C-38 24-63 15-64 1Z", "#4da466") +
      p("M-64-1C-65-18-34-28 3-28C41-28 67-16 64 1C62 14 34 20-3 20C-38 20-63 12-64-1Z", "#7fca74") +
      palm(-54, 2, .72) + tree(50, -10, .7) + LANDMARKS[index]() +
      (grown(10) ? tree(-36, 15, .62) : "") + (grown(25) ? palm(52, 9, .8, true) : "") +
      (grown(40) ? house(-51, 15, .52) : "") + (grown(55) ? tree(30, 18, .72) + tree(42, 14, .5) : "") +
      (grown(70) ? [[-18,18],[-10,22],[8,21],[16,17],[2,16]].map(([x, y], i) => dot(x, y, 3, ["#ff6fa5","#ffd054","#fff"][i % 3])).join("") : "") +
      (grown(85) ? house(49, 21, .5, "#3478b8") : "") +
      (grown(100) ? line("M-66 8V-78", "#fff", 3) + p("M-65-78H-37L-44-69L-37-60H-65Z", "#ffc43d") + star(-53, -69, 6, "#8a5a00") : "");
  }

  function boat(x, y, scale = 1) {
    return at(x, y, scale, `<g class="bob">${line("M-34 11Q0 17 36 9", "#e8fbf7", 3)}${line("M-18 0L-24 10M18 0L24 9", "#8b5a38", 3)}${line("M1 0V-52", "#74482f", 3)}` +
      p("M4-50Q31-27 31-7H4Z", "#ffc43d") + p("M4-38Q20-29 25-22L4-23Z", "#e85b56") + p("M-3-45Q-24-22-25-7H-3Z", "#fff4e1") +
      p("M-40-7Q0 5 40-9Q31 8 22 9H-22Q-34 7-40-7Z", "#d9473f") + line("M-32-2Q0 7 32-3", "#fff4e1", 2) + "</g>");
  }

  function backdrop(id, time, width, height, horizon) {
    const c = SKY[time], gradient = (name, colors) =>
      `<linearGradient id="${id}-${name}" x1="0" y1="0" x2="0" y2="1">${colors.map((color, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"/>`).join("")}</linearGradient>`;
    const x = n => Math.round(n * width), h = n => Math.round(horizon - n * horizon);
    let night = "", waves = "";
    if (time === "night") for (let i = 0; i < width / 14; i++) night += dot((i * 137) % width, (i * 53) % Math.max(1, horizon - 25), i % 5 ? 1 : 1.9, "#fff8d8");
    for (let i = 0; i < (width * (height - horizon)) / 7500; i++) {
      const wx = (i * 173.3) % width, wy = horizon + 12 + (i * 61.7) % (height - horizon - 12), w = 6 + (wy - horizon) / 22;
      waves += line(`M${wx.toFixed(0)} ${wy.toFixed(0)}q${w.toFixed(0)}-5 ${(w * 2).toFixed(0)} 0`, "#dffcf6", 1.5);
    }
    const cloud = (cx, cy, s) => at(x(cx), horizon * cy, s, p("M-55 10Q-60-8-36-9Q-31-31-6-24Q14-38 30-15Q57-18 58 10Z", c.cloud, 'opacity=".65"'));
    const r = Math.min(44, horizon * .2), ox = x(.87), oy = horizon * (time === "day" ? .3 : .62);
    return `<defs>${gradient("sky", c.sky)}${gradient("sea", c.sea)}</defs>` +
      `<rect width="${width}" height="${height}" fill="url(#${id}-sky)"/>${night}` +
      `<circle cx="${ox}" cy="${oy}" r="${r * 1.8}" fill="${c.orb}" opacity=".15"/>${dot(ox, oy, r, c.orb)}` +
      `<g class="drift">${cloud(.64, .25, .9)}${cloud(.76, .57, .6)}${cloud(.96, .4, .65)}</g>` +
      p(`M0 ${horizon}L0 ${h(.12)}Q${x(.06)} ${h(.3)} ${x(.12)} ${h(.1)}Q${x(.19)} ${h(.04)} ${x(.27)} ${horizon}ZM${x(.5)} ${horizon}Q${x(.58)} ${h(.06)} ${x(.63)} ${h(.24)}Q${x(.68)} ${h(.06)} ${x(.76)} ${horizon}Z`, c.hill[0]) +
      p(`M${x(.08)} ${horizon}Q${x(.2)} ${h(.2)} ${x(.33)} ${horizon}ZM${x(.68)} ${horizon}Q${x(.85)} ${h(.22)} ${width} ${h(.1)}V${horizon}Z`, c.hill[1]) +
      `<rect y="${horizon}" width="${width}" height="${height - horizon}" fill="url(#${id}-sea)"/><g opacity=".28">${waves}</g>`;
  }

  const WIDE = {width: 1200, height: 710, horizon: 238, start: [55, 640], scale: 1,
    points: [[150,560],[348,620],[258,438],[410,335],[590,368],[548,522],[742,610],[895,506],[752,404],[862,300],[1075,362],[1068,575]]};
  const TALL = {width: 420, height: 720, horizon: 96, start: [45, 678], scale: .72,
    points: [[76,621],[214,644],[346,596],[344,470],[206,494],[74,446],[80,316],[214,340],[344,310],[340,186],[210,204],[84,174]]};

  function map(id, layout, {time, progress, voyage, current, year = 2027}) {
    const {width, height, horizon, start, points, scale} = layout;
    const stops = [start, ...points];
    let route = `M${start}`;
    for (let i = 1; i < stops.length; i++) {
      const [ax, ay] = stops[i - 1], [bx, by] = stops[i];
      route += ` Q${(ax + bx) / 2 + (by - ay) * .16} ${(ay + by) / 2 - (bx - ax) * .16} ${bx} ${by}`;
    }
    const where = Math.max(0, voyage + 1), from = Math.min(Math.floor(where), stops.length - 2), t = where - from;
    const bx = stops[from][0] + (stops[from + 1][0] - stops[from][0]) * t;
    const by = stops[from][1] + (stops[from + 1][1] - stops[from][1]) * t;
    const order = points.map((point, index) => ({point, index})).sort((a, b) => a.point[1] - b.point[1]);
    const sized = y => layout === WIDE ? .66 + (y - horizon) / (height - horizon) * .38 : scale;
    const islands = order.map(({point: [x, y], index}) => {
      const label = `${MONTHS[index]}: ${progress[index]}% complete`;
      return `<a class="island" href="#m${String(index + 1).padStart(2, "0")}" aria-label="${esc(label)}" data-tip="${esc(label)}" data-k="island-${id}-${index}">` +
        `${at(x, y, sized(y), `<g class="island-body">${island(index, progress[index])}</g>`)}</a>`;
    }).join("");
    // Labels come last, so a nearer island can never cover one.
    const labels = order.map(({point: [x, y], index}) => at(x, y + sized(y) * 48, layout === WIDE ? 1 : .92,
      `<g class="map-tag"><rect x="-42" y="-12" width="84" height="24" rx="12" fill="${index === current ? "#ffd054" : "#082d39"}"/>` +
      dot(-30, 0, 4.5, QUARTER[Math.floor(index / 3)]) +
      `<text x="-21" y="4.5" class="map-label" fill="${index === current ? "#082d39" : "#fff"}">${MONTHS[index].slice(0, 3)}</text>` +
      `<text x="36" y="4.5" text-anchor="end" class="map-value" fill="${index === current ? "#082d39" : "#c4e4e0"}">${progress[index]}%</text></g>`)).join("");
    const afloat = where % 1 ? [bx, by + 18] : where === 0 ? [bx, by] : [bx + 50 * scale, by + 44 * scale];
    return `<svg class="map map-${id}" viewBox="0 0 ${width} ${height}" role="group" aria-label="Map of ${year}: one island for each month">` +
      backdrop(id, time, width, height, horizon) + p(route, "none", 'stroke="#f4fffb" stroke-opacity=".75" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"') +
      islands + `<g pointer-events="none">${labels}${boat(afloat[0], afloat[1], scale * .85)}</g></svg>`;
  }

  function banner(id, {time, months, progress}) {
    const single = months.length === 1;
    const spots = single ? [[870, 206, 1.3]] : [[655, 216, .78], [865, 176, .78], [1075, 220, .78]];
    return `<svg class="banner-art" viewBox="0 0 1200 290" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">` +
      backdrop(id, time, 1200, 290, 130) + spots.map(([x, y, s], i) => at(x, y, s, island(months[i], progress[i]))).join("") +
      boat(single ? 1070 : 745, single ? 250 : 268, .85) + "</svg>";
  }

  const AREA = Object.assign(Object.create(null), {
    "Career": () => LANDMARKS[7](), "Finances": () => LANDMARKS[4](),
    "Projects": () => LANDMARKS[3](), "Health & lifestyle": () => LANDMARKS[1](), "Emergency fund": () => LANDMARKS[5]()
  });
  const emblem = category => `<svg class="emblem" viewBox="-66 -106 132 132" aria-hidden="true"><ellipse cy="6" rx="60" ry="18" fill="#7fca74"/>${(AREA[category] || (() => palm(0, 4, 1.5)))()}</svg>`;
  const thumb = (index, progress) => `<svg class="thumb" viewBox="-92 -118 184 174" aria-hidden="true">${island(index, progress)}</svg>`;

  root.Art = {timeOfDay, banner, emblem, thumb,
    voyage: options => map("wide", WIDE, options) + map("tall", TALL, options)};
})(globalThis);
