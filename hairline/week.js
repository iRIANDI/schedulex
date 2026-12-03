/**
 * Week: an empty planner rack holding seven day dividers, Monday at the back.
 * Their tabs step across the top like a real divider set, and every page is
 * ruled but unwritten: the week holds nothing yet. The divider under the
 * pointer stands up and lifts, its neighbours lean away in turn, staggered
 * outwards on the 700ms lift curve. At rest, today's tab carries the one
 * bright punch. The slider is the stagger, in ms.
 *
 * Pattern borrowed from Riffle (one of many): tweens, a stagger by distance,
 * identity by geometry (stepped tabs, seven punches with the day's one marked),
 * and a hit test on static bands along the resting top edges.
 */
const {
  Cam, clamp, facing, fillet, fit, hull, open, poly, proj, rad, ringAt, rrect, run, seg,
  tdone, tset, tval, tween, disposer, mk, place, pointer, reflect, register,
} = HL;

const N = 7, W = 86, H = 58, G = 14, TW = 18, TH = 7, TK = 1.4;
const REST = -14, BACK = -26, FWD = 18, LIFT = 15;
const X0 = -5, X1 = W + 5, Y0 = -9, Y1 = (N - 1) * G + 9, WH = 18, WR = 6, WT = 2.4;
/** Tab offsets step across the width, one per day, the way a divider set is cut. */
const TAB = (i) => 4 + i * ((W - TW - 8) / (N - 1));

/** A run of points ordered left to right on screen. */
const LR = (pts) => (pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse());

/** The rack, which never moves: `far` is painted before the dividers, `near` after them. */
function rack(P, front, outer, inner) {
  const far = [
    [poly(hull(ringAt(P, outer, 0).concat(ringAt(P, outer, WH)))), "sil"],
    [poly(ringAt(P, inner, WH)), "nf"],
    [open(ringAt(P, run(inner, (q) => !front(q)), 2.5)), "nf lo"],
  ];
  const iF = LR(ringAt(P, run(inner, front), WH)), oT = LR(ringAt(P, run(outer, front), WH)), oB = LR(ringAt(P, run(outer, front), 0));
  // a label slot on the front, left empty: the week has no name written on it yet
  const hx = (X0 + X1) / 2, onFront = (ring) => ring.map((q) => P(q.u, Y1, q.v));
  const near = [
    [poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), "fo"],
    [open(oT), "nf lo"],
    [open(iF), "nf"],
    [open([oT[0], ...oB, oT[oT.length - 1]]), "nf sil"],
    [poly(onFront(rrect(hx - 16, 5.5, hx + 16, 12, 2.4, 5))), "nf"],
    [poly(onFront(rrect(hx - 14.4, 7, hx + 14.4, 10.5, 1.4, 5))), "nf lo dash"],
  ];
  return { far, near };
}

/** Divider i (0 = Monday, at the back): its filleted outline with the day's tab, upright in its own plane. */
function divider(i) {
  const t0 = TAB(i);
  const shape = fillet(
    [[0, 0], [W, 0], [W, H], [t0 + TW, H], [t0 + TW, H + TH], [t0, H + TH], [t0, H], [0, H]],
    [1, 1, 3.2, 1.6, 2.4, 2.4, 1.6, 3.2],
  );
  return { t0, shape };
}

/** Divider i leaning th degrees (negative leans back) and lifted: its paths and its seven punches. */
function pose(P, i, t0, shape, th, lift) {
  const yb = i * G, s = Math.sin(rad(th)), c = Math.cos(rad(th));
  const w = (u, v) => P(u, yb + v * s, v * c + lift);
  const wb = (u, v) => P(u, yb + v * s - TK * c, v * c + TK * s + lift);
  const punch = [];
  for (let k = 0; k < N; k++) punch.push(w(t0 + 2.6 + k * 2.15, H + TH / 2));
  return {
    back: poly(shape.map((p) => wb(p[0], p[1]))),
    face: poly(shape.map((p) => w(p[0], p[1]))),
    head: seg(w(6, H - 9), w(W - 6, H - 9)),
    rules: [H - 17, H - 24, H - 31, H - 38, H - 45].map((v) => seg(w(6, v), w(W - 6, v))).join(""),
    punch,
  };
}

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let stag = value;
  const today = (new Date().getDay() + 6) % 7;

  const C = Cam(45, 0.5, 1.6);
  fit(C, [[X0, Y0, 0], [X1, Y1, -8], [X1, Y0, 0], [X0, Y1, 0], [X0, Y0, H + TH], [X1, Y0, H + TH + LIFT]], 200, 166);
  const P = proj(C), front = facing(C);
  const outer = rrect(X0, Y0, X1, Y1, WR, 6), inner = rrect(X0 + WT, Y0 + WT, X1 - WT, Y1 - WT, WR - WT, 6);
  const paths = rack(P, front, outer, inner);

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, outer, 0, 14);
  for (const [d, cls] of paths.far) mk("path", { d, class: cls }, g);

  const cards = [];
  for (let i = 0; i < N; i++) {
    const { t0, shape } = divider(i);
    const grp = mk("g", {}, g);
    const back = mk("path", { class: "lo" }, grp), face = mk("path", { class: "sil" }, grp);
    const head = mk("path", { class: "nf" }, grp), rules = mk("path", { class: "nf lo dash" }, grp);
    // the day, punched on its tab: seven holes, its own one marked; today's carries the bright punch at rest
    const punch = [];
    for (let k = 0; k < N; k++) punch.push(mk("circle", { r: 0.85, class: "dot " + (k === i ? (i === today ? "" : "m") : "off") }, grp));
    cards.push({ t0, shape, back, face, head, rules, punch, a: tween(REST), z: tween(0) });
  }

  for (const [d, cls] of paths.near) mk("path", { d, class: cls }, g);

  // hit bands along the RESTING top edges: they never move, and nothing draws them
  const top = (i) => P(W / 2, i * G + H * Math.sin(rad(REST)), H * Math.cos(rad(REST)));
  const c0 = top(0), c1 = top(1), d = [c1[0] - c0[0], c1[1] - c0[1]];
  const px0 = P(0, 0, 0), px1 = P(1, 0, 0), ex = [px1[0] - px0[0], px1[1] - px0[1]];
  const HALF = W / 2 + 6, det = d[0] * ex[1] - d[1] * ex[0];

  function hit([x, y]) {
    const qx = x - c0[0], qy = y - c0[1];
    const s = (qx * ex[1] - qy * ex[0]) / det, r = (d[0] * qy - d[1] * qx) / det;
    if (Math.abs(r) > HALF || s < -0.5 || s > N + 1) return -1;
    return clamp(Math.round(s), 0, N - 1);
  }

  function draw(i, th, lift) {
    const cd = cards[i], q = pose(P, i, cd.t0, cd.shape, th, lift);
    cd.back.setAttribute("d", q.back);
    cd.face.setAttribute("d", q.face);
    cd.head.setAttribute("d", q.head);
    cd.rules.setAttribute("d", q.rules);
    cd.punch.forEach((el, k) => place(el, q.punch[k]));
  }

  const B = register(stage, (_dt, now) => {
    let moving = false;
    cards.forEach((cd, i) => { draw(i, tval(cd.a, now), tval(cd.z, now)); if (!tdone(cd.a, now) || !tdone(cd.z, now)) moving = true; });
    return moving;
  });
  bag.add(B.unregister);

  let act = -1;
  const caption = (a) => (a < 0 ? "rest" : "day " + (a + 1) + " · 0");
  function setActive(a) {
    if (a === act) return;
    const now = performance.now(), from = a >= 0 ? a : act;
    act = a;
    cards.forEach((cd, i) => {
      const delay = Math.abs(i - from) * stag;
      const th = a < 0 ? REST : i < a ? BACK : i > a ? FWD : 0;
      tset(cd.a, th, now, delay); tset(cd.z, a === i ? LIFT : 0, now, delay);
      cd.face.classList.toggle("hi", i === a); cd.head.classList.toggle("hi", i === a);
      // the rest mark gives the bright up while the pointer chooses
      cd.punch[i].classList.toggle("m", a >= 0 || i !== today);
    });
    read.textContent = caption(a);
    B.wake();
  }

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { stag = v; },
    destroy: bag.dispose,
  };
}

hairline({
  name: "week",
  means: "An empty planner rack of seven ruled day dividers: the day under the pointer stands up, and it holds nothing yet.",
  rules: [1, 2, 4, 5, 10],
  range: [0, 45, 95],
  tour: [[150, 150], [215, 128], [270, 112], null],
  mount,
});
