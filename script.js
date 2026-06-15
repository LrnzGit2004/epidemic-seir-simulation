/*
 * Modèle SEIR sur grille (extension du Jeu de la Vie de Conway)
 * ---------------------------------------------------------------
 * États : S (sain), E (exposé/incubation), I (infecté/contagieux), R (rétabli/immunisé)
 *
 * Règles de transition (par "jour"/tick) :
 *  - S -> E : probabiliste, dépend du nombre de voisins infectés (I),
 *             du port du masque (source ET cible), de la zone (ventilée ou non)
 *             et, si actif, de la proximité de l'enseignant mobile.
 *  - E -> I : déterministe, après "incubationDuration" jours
 *  - I -> R : déterministe, après "infectionDuration" jours
 *  - R       : état absorbant (immunité permanente, modèle simplifié)
 *
 * Voisinage : voisinage de Moore (8 cases) ou élargi (24 cases) selon
 * le paramètre "radius", qui représente le niveau de distanciation.
 *
 * Enseignant : agent indépendant possédant son propre état SEIR, qui se
 * déplace selon un parcours en serpentin (boustrophédon) sur la grille.
 * Lorsqu'il est infecté, il augmente le risque pour les élèves adjacents
 * d'un facteur "teacherRisk" (interaction rapprochée).
 *
 * Zones ventilées : les colonnes situées le long des murs (fenêtres)
 * bénéficient d'une réduction de transmission si l'aération est activée.
 */

const ROWS = 4,
  COLS = 8;
const TOTAL = ROWS * COLS;
const STATE_CLASS = { S: "s", E: "e", I: "i", R: "r" };
const STATE_LABEL = { S: "Sain", E: "Exposé", I: "Infecté", R: "Rétabli" };
const STATE_VAR = {
  S: "var(--s-color)",
  E: "var(--e-color)",
  I: "var(--i-color)",
  R: "var(--r-color)",
};

function buildTeacherPath() {
  const path = [];
  for (let r = 0; r < ROWS; r++) {
    if (r % 2 === 0) {
      for (let c = 0; c < COLS; c++) path.push([r, c]);
    } else {
      for (let c = COLS - 1; c >= 0; c--) path.push([r, c]);
    }
  }
  return path;
}
const TEACHER_PATH = buildTeacherPath();

let grid, teacher, day, history, running, timer;

const els = {
  grid: document.getElementById("grid"),
  dayCount: document.getElementById("dayCount"),
  transmission: document.getElementById("transmissionRate"),
  transmissionVal: document.getElementById("transmissionVal"),
  radius: document.getElementById("radius"),
  incub: document.getElementById("incubationDuration"),
  incubVal: document.getElementById("incubVal"),
  infect: document.getElementById("infectionDuration"),
  infectVal: document.getElementById("infectVal"),
  vacc: document.getElementById("vaccinationRate"),
  vaccVal: document.getElementById("vaccVal"),
  maskRate: document.getElementById("maskRate"),
  maskRateVal: document.getElementById("maskRateVal"),
  maskEffect: document.getElementById("maskEffect"),
  maskEffectVal: document.getElementById("maskEffectVal"),
  ventilationOn: document.getElementById("ventilationOn"),
  ventilationEffect: document.getElementById("ventilationEffect"),
  ventilationVal: document.getElementById("ventilationVal"),
  teacherEnabled: document.getElementById("teacherEnabled"),
  teacherRisk: document.getElementById("teacherRisk"),
  teacherRiskVal: document.getElementById("teacherRiskVal"),
  playPause: document.getElementById("playPauseBtn"),
  step: document.getElementById("stepBtn"),
  reset: document.getElementById("resetBtn"),
  statS: document.getElementById("statS"),
  statE: document.getElementById("statE"),
  statI: document.getElementById("statI"),
  statR: document.getElementById("statR"),
  teacherState: document.getElementById("teacherState"),
  chart: document.getElementById("chart"),
};

const ctx = els.chart.getContext("2d");

function params() {
  return {
    transmission: +els.transmission.value / 100,
    radius: +els.radius.value,
    incubation: +els.incub.value,
    infection: +els.infect.value,
    vaccination: +els.vacc.value / 100,
    maskRate: +els.maskRate.value / 100,
    maskEffect: +els.maskEffect.value / 100,
    ventilationOn: els.ventilationOn.checked,
    ventilationEffect: +els.ventilationEffect.value / 100,
    teacherEnabled: els.teacherEnabled.checked,
    teacherRisk: +els.teacherRisk.value,
  };
}

function buildGrid() {
  els.grid.innerHTML = "";
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const div = document.createElement("div");
      div.className = "cell";
      div.tabIndex = 0;
      div.setAttribute("role", "button");
      div.addEventListener("click", () => toggleCell(r, c));
      div.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleCell(r, c);
        }
      });
      els.grid.appendChild(div);
    }
  }
}

function toggleCell(r, c) {
  if (running) return;
  const cell = grid[r][c];
  if (cell.state === "I") {
    grid[r][c] = { ...cell, state: "S", timer: 0 };
  } else {
    grid[r][c] = { ...cell, state: "I", timer: params().infection };
  }
  render();
}

// Probability that a single contact transmits the disease,
// given mask status of both parties, the proximity weight and the zone.
function transmissionProb(p, sourceMasked, targetMasked, weight, inWindowZone) {
  let t = p.transmission * weight;
  if (sourceMasked) t *= 1 - p.maskEffect;
  if (targetMasked) t *= 1 - p.maskEffect;
  if (inWindowZone) t *= 1 - p.ventilationEffect;
  return Math.min(Math.max(t, 0), 1);
}

function countInfectedNeighborsProb(p, r, c, cell) {
  // returns probability of staying safe (product of (1-prob) over all risky contacts)
  const inWindowZone = p.ventilationOn && (c === 0 || c === COLS - 1);
  let probSafe = 1;

  for (let dr = -p.radius; dr <= p.radius; dr++) {
    for (let dc = -p.radius; dc <= p.radius; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr,
        nc = c + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      const neighbor = grid[nr][nc];
      if (neighbor.state === "I") {
        const prob = transmissionProb(
          p,
          neighbor.masked,
          cell.masked,
          1,
          inWindowZone,
        );
        probSafe *= 1 - prob;
      }
    }
  }

  if (p.teacherEnabled && teacher.state === "I") {
    const dist = Math.max(Math.abs(teacher.r - r), Math.abs(teacher.c - c));
    if (dist <= 1) {
      const prob = transmissionProb(
        p,
        teacher.masked,
        cell.masked,
        p.teacherRisk,
        inWindowZone,
      );
      probSafe *= 1 - prob;
    }
  }

  return probSafe;
}

function countStates() {
  const c = { S: 0, E: 0, I: 0, R: 0 };
  for (let r = 0; r < ROWS; r++)
    for (let col = 0; col < COLS; col++) c[grid[r][col].state]++;
  return c;
}

function recordHistory() {
  const c = countStates();
  history.S.push(c.S);
  history.E.push(c.E);
  history.I.push(c.I);
  history.R.push(c.R);
}

function step() {
  const p = params();
  const next = grid.map((row) => row.map((cell) => ({ ...cell })));

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = grid[r][c];
      if (cell.state === "S") {
        const probSafe = countInfectedNeighborsProb(p, r, c, cell);
        if (probSafe < 1 && Math.random() > probSafe) {
          next[r][c] = { ...cell, state: "E", timer: p.incubation };
        }
      } else if (cell.state === "E") {
        const t = cell.timer - 1;
        next[r][c] =
          t <= 0
            ? { ...cell, state: "I", timer: p.infection }
            : { ...cell, state: "E", timer: t };
      } else if (cell.state === "I") {
        const t = cell.timer - 1;
        next[r][c] =
          t <= 0
            ? { ...cell, state: "R", timer: 0 }
            : { ...cell, state: "I", timer: t };
      }
    }
  }

  const nextTeacher = { ...teacher };
  if (p.teacherEnabled) {
    if (teacher.state === "S") {
      let probSafe = 1;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = teacher.r + dr,
            nc = teacher.c + dc;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
          if (grid[nr][nc].state === "I") {
            const prob = transmissionProb(
              p,
              grid[nr][nc].masked,
              teacher.masked,
              p.teacherRisk,
              false,
            );
            probSafe *= 1 - prob;
          }
        }
      }
      if (probSafe < 1 && Math.random() > probSafe) {
        nextTeacher.state = "E";
        nextTeacher.timer = p.incubation;
      }
    } else if (teacher.state === "E") {
      const t = teacher.timer - 1;
      if (t <= 0) {
        nextTeacher.state = "I";
        nextTeacher.timer = p.infection;
      } else nextTeacher.timer = t;
    } else if (teacher.state === "I") {
      const t = teacher.timer - 1;
      if (t <= 0) {
        nextTeacher.state = "R";
        nextTeacher.timer = 0;
      } else nextTeacher.timer = t;
    }

    nextTeacher.pathIndex = (teacher.pathIndex + 1) % TEACHER_PATH.length;
    [nextTeacher.r, nextTeacher.c] = TEACHER_PATH[nextTeacher.pathIndex];
  }

  grid = next;
  teacher = nextTeacher;
  day++;
  recordHistory();
  render();
  drawChart();

  const counts = countStates();
  const teacherDone =
    !p.teacherEnabled || teacher.state === "S" || teacher.state === "R";
  if (counts.E === 0 && counts.I === 0 && teacherDone && running) pause();
}

function render() {
  const p = params();
  els.dayCount.textContent = day;
  const cells = els.grid.children;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      const cellEl = cells[idx];
      const cell = grid[r][c];
      let cls = "cell " + STATE_CLASS[cell.state];
      if (cell.masked) cls += " masked";
      if (p.ventilationOn && (c === 0 || c === COLS - 1)) cls += " window-zone";
      cellEl.className = cls;

      const isTeacherHere =
        p.teacherEnabled && teacher.r === r && teacher.c === c;
      if (isTeacherHere) {
        cellEl.style.boxShadow = "0 0 0 3px " + STATE_VAR[teacher.state];
        const iconHTML = '<i class="fas fa-chalkboard-user"></i>';
        cellEl.innerHTML = iconHTML;
      } else {
        cellEl.style.boxShadow = "";
        cellEl.textContent = "";
      }
    }
  }
  const counts = countStates();
  els.statS.textContent = counts.S;
  els.statE.textContent = counts.E;
  els.statI.textContent = counts.I;
  els.statR.textContent = counts.R;

  if (p.teacherEnabled) {
    els.teacherState.innerHTML =
      '<i class="fas fa-chalkboard-user"></i> ' + STATE_LABEL[teacher.state];
    els.teacherState.style.color = STATE_VAR[teacher.state];
  } else {
    els.teacherState.innerHTML =
      '<i class="fas fa-chalkboard-user"></i> inactif';
    els.teacherState.style.color = "var(--text-muted)";
  }
}

function drawChart() {
  const w = els.chart.width,
    h = els.chart.height;
  const pad = { left: 36, right: 10, top: 10, bottom: 24 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.clearRect(0, 0, w, h);
  ctx.font = "11px IBM Plex Mono, monospace";
  ctx.strokeStyle = "#dde3e9";
  ctx.fillStyle = "#6b7a8a";
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = pad.top + plotH - (i / 4) * plotH;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + plotW, y);
    ctx.stroke();
    ctx.fillText(Math.round((i / 4) * TOTAL), 4, y + 4);
  }

  const days = history.S.length;
  if (days < 2) return;
  const xStep = plotW / (days - 1);

  const drawLine = (data, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.forEach((v, i) => {
      const x = pad.left + i * xStep;
      const y = pad.top + plotH - (v / TOTAL) * plotH;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };

  drawLine(history.S, "#6f93b3");
  drawLine(history.E, "#e0a23a");
  drawLine(history.I, "#df5a59");
  drawLine(history.R, "#4ca37e");

  ctx.fillStyle = "#6b7a8a";
  ctx.fillText("Jours →", pad.left + plotW - 44, h - 6);
}

function resetSim() {
  pause();
  const p = params();
  day = 0;
  history = { S: [], E: [], I: [], R: [] };
  grid = [];
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) {
      const state = Math.random() < p.vaccination ? "R" : "S";
      const masked = Math.random() < p.maskRate;
      row.push({ state, timer: 0, masked });
    }
    grid.push(row);
  }
  const candidates = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (grid[r][c].state === "S") candidates.push([r, c]);
  if (candidates.length) {
    const [r, c] = candidates[Math.floor(Math.random() * candidates.length)];
    grid[r][c] = { ...grid[r][c], state: "I", timer: p.infection };
  }

  teacher = {
    r: TEACHER_PATH[0][0],
    c: TEACHER_PATH[0][1],
    pathIndex: 0,
    state: "S",
    timer: 0,
    masked: Math.random() < p.maskRate,
  };

  recordHistory();
  render();
  drawChart();
}

function play() {
  running = true;
  els.playPause.innerHTML = '<i class="fas fa-pause"></i> Pause';
  timer = setInterval(step, 600);
}

function pause() {
  running = false;
  els.playPause.innerHTML = '<i class="fas fa-play"></i> Démarrer';
  clearInterval(timer);
}

els.playPause.addEventListener("click", () => (running ? pause() : play()));
els.step.addEventListener("click", () => {
  if (!running) step();
});
els.reset.addEventListener("click", resetSim);
els.ventilationOn.addEventListener("change", render);
els.teacherEnabled.addEventListener("change", render);

function bindSliderDisplay(input, span, suffix = "", formatter = null) {
  const update = () =>
    (span.textContent = formatter
      ? formatter(input.value)
      : input.value + suffix);
  input.addEventListener("input", update);
  update();
}

bindSliderDisplay(els.transmission, els.transmissionVal, "%");
bindSliderDisplay(els.incub, els.incubVal, " jours");
bindSliderDisplay(els.infect, els.infectVal, " jours");
bindSliderDisplay(els.vacc, els.vaccVal, "%");
bindSliderDisplay(els.maskRate, els.maskRateVal, "%");
bindSliderDisplay(els.maskEffect, els.maskEffectVal, "%");
bindSliderDisplay(els.ventilationEffect, els.ventilationVal, "%");
bindSliderDisplay(
  els.teacherRisk,
  els.teacherRiskVal,
  "",
  (v) => "x" + (+v).toFixed(1),
);

buildGrid();
resetSim();
