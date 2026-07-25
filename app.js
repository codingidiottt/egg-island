/**
 * 欢迎登陆蛋岛！— 舞台点歌 + 抽卡
 * 音频：本地 mp3 片段
 */

import { looks, stickers } from "./data.js";

/** @typedef {{ id: string, song: string, lyric: string, image: string, audio: string, accent?: string }} Look */
/** @typedef {{ id: string, label: string, lyric: string, song: string, image: string, audio: string, color?: string }} Sticker */

const AUDIO_NOT_READY = "音频未就绪";
const EMPTY_POOL_MSG = "暂无卡面";

/** Singleton audio player — stage & draw share one element */
function createAudioPlayer() {
  /** @type {HTMLAudioElement} */
  const el = document.getElementById("player");

  /** @type {Set<(status: { ok: boolean, message?: string }) => void>} */
  const listeners = new Set();

  /** @type {"stage"|"draw"|null} */
  let activeSource = null;

  /** @param {(status: { ok: boolean, message?: string }) => void} cb */
  function onStatus(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function report(ok, message) {
    listeners.forEach((cb) => cb({ ok, message: ok ? undefined : message }));
  }

  /**
   * @param {string} src
   * @param {{ replay?: boolean, source?: "stage"|"draw" }} [opts]
   */
  async function play(src, opts = {}) {
    activeSource = opts.source ?? null;

    if (!src) {
      report(false, AUDIO_NOT_READY);
      return;
    }

    const sameSrc =
      el.src &&
      (el.src.endsWith(src.replace(/^\.\//, "")) ||
        el.src.includes(encodeURI(src.replace(/^\.\//, ""))));

    try {
      if (!sameSrc || !opts.replay) {
        el.src = src;
        el.load();
      } else {
        el.currentTime = 0;
      }

      await el.play();
      report(true);
    } catch {
      report(false, AUDIO_NOT_READY);
    }
  }

  el.addEventListener("error", () => report(false, AUDIO_NOT_READY));

  return { el, play, onStatus, getActiveSource: () => activeSource };
}

/** Tab switching — does NOT pause audio on view change */
function createViewRouter() {
  const tabs = /** @type {NodeListOf<HTMLButtonElement>} */ (
    document.querySelectorAll(".tab")
  );
  const views = {
    stage: document.getElementById("view-stage"),
    draw: document.getElementById("view-draw"),
  };

  /** @param {"stage"|"draw"} name */
  function switchTo(name) {
    tabs.forEach((tab) => {
      const active = tab.dataset.view === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    Object.entries(views).forEach(([key, view]) => {
      const active = key === name;
      view.classList.toggle("is-active", active);
      view.hidden = !active;
    });
  }

  tabs.forEach((tab) => {
    tab.setAttribute("role", "tab");
    tab.addEventListener("click", () => {
      const view = tab.dataset.view;
      if (view === "stage" || view === "draw") switchTo(view);
    });
  });

  switchTo("stage");
  return { switchTo };
}

/** Stage: orbit looks, click to play */
function createStageView(audioPlayer) {
  const orbit = document.getElementById("orbit");
  const titleEl = document.getElementById("stage-title");
  const metaEl = document.getElementById("stage-meta");
  const lyricEl = document.getElementById("stage-lyric");
  const playingBox = document.getElementById("stage-playing");

  /** @type {Look | null} */
  let selected = null;

  function setPlayingInfo(look, errorMsg) {
    playingBox.classList.toggle("has-error", Boolean(errorMsg));
    playingBox.classList.toggle("has-lyric", Boolean(look));

    if (!look) {
      lyricEl.textContent = "";
      titleEl.textContent = "";
      metaEl.hidden = true;
      metaEl.textContent = "";
      return;
    }

    lyricEl.textContent = look.lyric;
    titleEl.textContent = look.song;

    if (errorMsg) {
      metaEl.hidden = false;
      metaEl.textContent = errorMsg;
    } else {
      metaEl.hidden = true;
      metaEl.textContent = "";
    }
  }

  audioPlayer.onStatus(({ ok, message }) => {
    if (audioPlayer.getActiveSource() !== "stage" || !selected) return;
    setPlayingInfo(selected, ok ? undefined : message);
  });

  function selectLook(look, btn) {
    const isReselect = selected?.id === look.id;
    selected = look;

    orbit.querySelectorAll(".look-node").forEach((node) => {
      node.classList.toggle("is-selected", node === btn);
    });

    setPlayingInfo(look);
    audioPlayer.play(look.audio, { replay: isReselect, source: "stage" });
  }

  function render() {
    orbit.replaceChildren();

    const count = looks.length;
    if (count === 0) return;

    looks.forEach((look, i) => {
      const angle = (360 / count) * i;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-node";
      btn.dataset.id = look.id;
      btn.title = `${look.song} · ${look.lyric}`;
      btn.setAttribute("aria-label", `${look.song}：${look.lyric}`);
      btn.style.setProperty("--angle", `${angle}deg`);
      btn.style.setProperty("--look-accent", look.accent ?? "#f0a0c8");

      const inner = document.createElement("span");
      inner.className = "look-inner";

      const img = document.createElement("img");
      img.src = look.image;
      img.alt = look.song;
      img.loading = "lazy";
      img.draggable = false;
      inner.appendChild(img);
      btn.appendChild(inner);

      btn.addEventListener("click", () => selectLook(look, btn));
      orbit.appendChild(btn);
    });
  }

  render();
}

/** Draw: random sticker with replacement */
function createDrawView(audioPlayer) {
  const drawBtn = document.getElementById("draw-btn");
  const card = document.getElementById("sticker-card");

  /** @type {Sticker | null} */
  let current = null;

  function setDrawDisabled(disabled, reason) {
    drawBtn.disabled = disabled;
    if (disabled && reason) {
      card.className = "sticker-card is-empty";
      card.innerHTML = `<p class="empty-pool-msg">${reason}</p>`;
    }
  }

  function renderCard(sticker, audioError) {
    card.className = "sticker-card is-visible";
    card.style.setProperty("--card-color", sticker.color ?? "#fffaf6");

    card.innerHTML = `
      <div class="card-image-wrap" id="card-img-wrap">
        <img src="${sticker.image}" alt="${sticker.label}" />
      </div>
      <div class="card-body">
        <p class="card-label">${sticker.label}</p>
        <p class="card-lyric">${sticker.lyric}</p>
        <p class="card-song">— ${sticker.song}</p>
        ${audioError ? `<p class="card-audio-hint">${audioError}</p>` : ""}
      </div>
    `;

    const wrap = card.querySelector("#card-img-wrap");
    const img = wrap.querySelector("img");
    img.addEventListener("error", () => {
      wrap.classList.add("is-fallback");
      img.remove();
    });

    requestAnimationFrame(() => {
      card.classList.remove("is-visible");
      void card.offsetWidth;
      card.classList.add("is-visible");
    });
  }

  audioPlayer.onStatus(({ ok, message }) => {
    if (audioPlayer.getActiveSource() !== "draw" || !current) return;
    const hint = card.querySelector(".card-audio-hint");
    if (ok) {
      hint?.remove();
    } else if (!hint) {
      const body = card.querySelector(".card-body");
      if (body) {
        const p = document.createElement("p");
        p.className = "card-audio-hint";
        p.textContent = message ?? AUDIO_NOT_READY;
        body.appendChild(p);
      }
    } else {
      hint.textContent = message ?? AUDIO_NOT_READY;
    }
  });

  if (stickers.length === 0) {
    setDrawDisabled(true, EMPTY_POOL_MSG);
    return;
  }

  drawBtn.addEventListener("click", () => {
    const idx = Math.floor(Math.random() * stickers.length);
    current = stickers[idx];
    renderCard(current);
    audioPlayer.play(current.audio, { source: "draw" });
  });
}

function init() {
  const audioPlayer = createAudioPlayer();
  createViewRouter();
  createStageView(audioPlayer);
  createDrawView(audioPlayer);
}

init();
