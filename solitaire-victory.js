/*!
 * solitaire-victory.js
 * The Solitaire victory animation as a drop-in canvas plugin.
 *
 * Version: 1.0.0
 * Author: Go Boldly Forward (https://goboldlyforward.com/)
 * Homepage: https://goboldlyforward.github.io/solitaire-victory/
 * License: MIT
 *
 * Pairs with solitaire-victory.css. Mount on an element (or pass nothing for a
 * fullscreen overlay) and deal:
 *
 *   const win = new SolitaireVictory('#stage');
 *   win.play('bounce').then(() => console.log('gg'));
 *
 *   // or the one-liner — fullscreen overlay, plays once, cleans up:
 *   SolitaireVictory.celebrate({ effect: 'scatter' });
 *
 * Effects ship in the box: bounce (the classic trail-smearing Solitaire
 * win), scatter, rain, fountain, cyclone.
 */

(function (global, factory) {
  if (typeof module === 'object' && typeof module.exports === 'object') {
    module.exports = factory();
  } else {
    global.SolitaireVictory = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUIT_COLORS = ['#1f2328', '#d6222a', '#d6222a', '#1f2328']; // ♠ ♥ ♦ ♣
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const CARD_RATIO = 1.4; // poker card: 2.5 × 3.5
  const INK = '#20242b';
  const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", serif';

  // Classic pip layouts. [col, row] in unit space: col ∈ {-1, 0, 1},
  // row ∈ [-1, 1]. Pips on the lower half draw upside down, as printed.
  const PIP_LAYOUTS = {
    2: [[0, -1], [0, 1]],
    3: [[0, -1], [0, 0], [0, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
    8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
    9: [[-1, -1], [1, -1], [-1, -1 / 3], [1, -1 / 3], [0, 0], [-1, 1 / 3], [1, 1 / 3], [-1, 1], [1, 1]],
    10: [[-1, -1], [1, -1], [0, -2 / 3], [-1, -1 / 3], [1, -1 / 3], [-1, 1 / 3], [1, 1 / 3], [0, 2 / 3], [-1, 1], [1, 1]],
  };

  const DEFAULTS = {
    effect: 'bounce',
    cards: 52,           // how many cards the effect animates
    cardWidth: 72,       // px; height follows the 2.5 × 3.5 poker ratio
    speed: 1,            // global time multiplier
    gravity: 2200,       // px/s²
    restitution: 0.82,   // bounce: energy kept per floor hit
    stagger: 0.4,        // bounce: seconds between launches
    piles: 4,            // bounce: foundation piles across the top
    loop: false,         // replay forever (rain recycles seamlessly)
    trails: null,        // null = effect default (bounce: true, rest: false)
    background: null,    // canvas backdrop color; null = transparent
    backColor: '#2b4d9b',// card-back color
    faceDownRatio: null, // null = effect default (rain 0.35, cyclone 0.25)
    onComplete: null,    // fn({ effect, willLoop }) — fires every completion
    autoplay: false,     // call play() on construct
  };

  /* ------------------------------------------------------------------ *
   *  Drawing helpers                                                    *
   * ------------------------------------------------------------------ */

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Heart in unit space (fits [-1,1]²), tip at the bottom.
  function heartSegments(ctx) {
    ctx.moveTo(0, -0.38);
    ctx.bezierCurveTo(0.32, -0.98, 0.98, -0.62, 0.96, -0.08);
    ctx.bezierCurveTo(0.94, 0.4, 0.4, 0.66, 0, 1);
    ctx.bezierCurveTo(-0.4, 0.66, -0.94, 0.4, -0.96, -0.08);
    ctx.bezierCurveTo(-0.98, -0.62, -0.32, -0.98, 0, -0.38);
  }

  function stemSegments(ctx) {
    ctx.moveTo(-0.34, 1);
    ctx.quadraticCurveTo(-0.05, 0.8, 0, 0.3);
    ctx.quadraticCurveTo(0.05, 0.8, 0.34, 1);
    ctx.closePath();
  }

  // suit: 0 spades, 1 hearts, 2 diamonds, 3 clubs. Fills at (x, y),
  // `size` tall. `flip` rotates 180° for lower-half pips.
  function drawSuit(ctx, suit, x, y, size, color, flip) {
    ctx.save();
    ctx.translate(x, y);
    if (flip) ctx.rotate(Math.PI);
    const s = size / 2;
    ctx.scale(s, s);
    ctx.beginPath();
    if (suit === 1) {
      heartSegments(ctx);
    } else if (suit === 2) {
      ctx.moveTo(0, -1);
      ctx.lineTo(0.72, 0);
      ctx.lineTo(0, 1);
      ctx.lineTo(-0.72, 0);
      ctx.closePath();
    } else if (suit === 0) {
      ctx.save();
      ctx.translate(0, -0.18);
      ctx.scale(0.95, -0.82);
      heartSegments(ctx);
      ctx.restore();
      stemSegments(ctx);
    } else {
      const r = 0.42;
      ctx.moveTo(r, -0.5);
      ctx.arc(0, -0.5, r, 0, Math.PI * 2);
      ctx.moveTo(-0.44 + r, 0.12);
      ctx.arc(-0.44, 0.12, r, 0, Math.PI * 2);
      ctx.moveTo(0.44 + r, 0.12);
      ctx.arc(0.44, 0.12, r, 0, Math.PI * 2);
      stemSegments(ctx);
    }
    ctx.restore();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawCardBase(ctx, w, h) {
    const lw = Math.max(1, w * 0.025);
    roundRectPath(ctx, lw / 2, lw / 2, w - lw, h - lw, w * 0.085);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = lw;
    ctx.stroke();
  }

  function drawCornerIndex(ctx, w, h, suit, rankIdx, color) {
    const ix = w * 0.135;
    ctx.font = `700 ${Math.round(w * 0.18)}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(RANKS[rankIdx], ix, h * 0.09);
    drawSuit(ctx, suit, ix, h * 0.09 + w * 0.19, w * 0.15, color, false);
  }

  function drawCardFace(ctx, w, h, suit, rankIdx) {
    const color = SUIT_COLORS[suit];
    drawCardBase(ctx, w, h);

    // Corner indices — top-left, then the same rotated 180° for bottom-right.
    drawCornerIndex(ctx, w, h, suit, rankIdx, color);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI);
    ctx.translate(-w / 2, -h / 2);
    drawCornerIndex(ctx, w, h, suit, rankIdx, color);
    ctx.restore();

    if (rankIdx === 0) {
      // Ace — one big pip (the ace of spades gets the traditional oversize).
      drawSuit(ctx, suit, w / 2, h / 2, suit === 0 ? w * 0.5 : w * 0.42, color, false);
    } else if (rankIdx <= 9) {
      const layout = PIP_LAYOUTS[rankIdx + 1];
      const colStep = w * 0.185;
      const rowStep = h * 0.295;
      for (let i = 0; i < layout.length; i++) {
        const px = w / 2 + layout[i][0] * colStep;
        const py = h / 2 + layout[i][1] * rowStep;
        drawSuit(ctx, suit, px, py, w * 0.19, color, layout[i][1] > 0);
      }
    } else {
      // Face card — framed court with a big letter and mirrored suits.
      const fx = w * 0.18;
      const fy = h * 0.15;
      ctx.fillStyle = suit === 1 || suit === 2
        ? 'rgba(214, 34, 42, 0.06)'
        : 'rgba(31, 35, 40, 0.05)';
      ctx.fillRect(fx, fy, w - fx * 2, h - fy * 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, w * 0.018);
      ctx.strokeRect(fx, fy, w - fx * 2, h - fy * 2);
      ctx.font = `700 ${Math.round(h * 0.26)}px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(RANKS[rankIdx], w / 2, h / 2);
      drawSuit(ctx, suit, w / 2, fy + h * 0.1, w * 0.16, color, false);
      drawSuit(ctx, suit, w / 2, h - fy - h * 0.1, w * 0.16, color, true);
    }
  }

  function drawCardBack(ctx, w, h, backColor) {
    drawCardBase(ctx, w, h);
    const m = w * 0.06;
    roundRectPath(ctx, m, m, w - m * 2, h - m * 2, w * 0.05);
    ctx.fillStyle = backColor;
    ctx.fill();
    ctx.save();
    ctx.clip();
    // Diagonal lattice, both directions.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = Math.max(1, w * 0.018);
    const step = w * 0.14;
    ctx.beginPath();
    for (let d = -h; d < w + h; d += step) {
      ctx.moveTo(d, 0);
      ctx.lineTo(d + h, h);
      ctx.moveTo(d, 0);
      ctx.lineTo(d - h, h);
    }
    ctx.stroke();
    ctx.restore();
    roundRectPath(ctx, m, m, w - m * 2, h - m * 2, w * 0.05);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.lineWidth = Math.max(1, w * 0.02);
    ctx.stroke();
  }

  /* ------------------------------------------------------------------ *
   *  Misc helpers                                                       *
   * ------------------------------------------------------------------ */

  const rand = (min, max) => min + Math.random() * (max - min);
  const randSign = () => (Math.random() < 0.5 ? -1 : 1);

  function buildDeck(count) {
    const deck = [];
    while (deck.length < count) {
      const start = deck.length;
      for (let s = 0; s < 4 && deck.length < count + 52; s++) {
        for (let r = 0; r < 13; r++) deck.push({ suit: s, rankIdx: r });
      }
      // Fisher–Yates the fresh block so subsets aren't always A♠..K♣.
      for (let i = deck.length - 1; i > start; i--) {
        const j = start + Math.floor(Math.random() * (i - start + 1));
        const t = deck[i];
        deck[i] = deck[j];
        deck[j] = t;
      }
    }
    return deck.slice(0, count);
  }

  /* ------------------------------------------------------------------ *
   *  Effects                                                            *
   *                                                                     *
   *  Each effect gets init(w) once per run and update(w, dt) per frame  *
   *  (dt is already speed-scaled seconds). update draws its cards and   *
   *  returns true when the run is finished.                             *
   * ------------------------------------------------------------------ */

  const EFFECTS = {

    // The classic. Cards launch one by one from foundation piles, bounce
    // off the floor, and smear trails because nothing ever repaints.
    bounce: {
      trails: true,
      init(w) {
        const st = w._st;
        const o = w.options;
        const piles = Math.max(1, Math.min(8, Math.round(o.piles)));
        st.piles = piles;
        st.total = Math.min(o.cards, piles * 13);
        st.launchIdx = 0;
        st.nextLaunchAt = 0.35;
        st.pileTopRank = [];
        for (let p = 0; p < piles; p++) st.pileTopRank[p] = 12;
        this._layoutPiles(w);
        this._paintPiles(w);
      },
      _layoutPiles(w) {
        const st = w._st;
        const cw = st.cw;
        const piles = st.piles;
        let gap = cw * 0.55;
        if (piles * cw + (piles - 1) * gap > w._cssWidth - 8) {
          gap = Math.max(4, (w._cssWidth - 8 - piles * cw) / Math.max(1, piles - 1));
        }
        const rowW = piles * cw + (piles - 1) * gap;
        const x0 = Math.max(4, (w._cssWidth - rowW) / 2);
        const y = Math.max(8, Math.min(w._cssHeight * 0.06, 60));
        st.pilePos = [];
        for (let p = 0; p < piles; p++) {
          st.pilePos.push({ x: Math.round(x0 + p * (cw + gap)), y: Math.round(y) });
        }
      },
      _paintPiles(w) {
        const st = w._st;
        for (let p = 0; p < st.piles; p++) {
          const pos = st.pilePos[p];
          if (st.pileTopRank[p] >= 0) {
            w._stampSprite(w._faceSprite(p % 4, st.pileTopRank[p]), pos.x, pos.y);
          } else {
            // Emptied foundation — the classic hollow outline.
            const ctx = w.ctx;
            roundRectPath(ctx, pos.x + 1, pos.y + 1, st.cw - 2, st.ch - 2, st.cw * 0.085);
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
            ctx.lineWidth = 2;
            ctx.stroke();
          }
        }
      },
      onResize(w) {
        this._layoutPiles(w);
        this._paintPiles(w);
      },
      update(w, dt) {
        const st = w._st;
        const o = w.options;
        st.t += dt;

        while (st.launchIdx < st.total && st.t >= st.nextLaunchAt) {
          const idx = st.launchIdx++;
          const p = idx % st.piles;
          const layer = Math.floor(idx / st.piles);
          const pos = st.pilePos[p];
          st.live.push({
            suit: p % 4,
            rankIdx: 12 - layer,
            x: pos.x,
            y: pos.y,
            vx: randSign() * rand(140, 420),
            vy: rand(-280, 30),
            done: false,
          });
          // Reveal what's underneath before the card flies away.
          st.pileTopRank[p] = idx + st.piles < st.total ? 12 - layer - 1 : -1;
          if (st.trails) this._paintPiles(w);
          st.nextLaunchAt += Math.max(0.05, o.stagger);
        }

        if (!st.trails) this._paintPiles(w);

        let allDone = st.launchIdx >= st.total;
        const floor = w._cssHeight;
        for (let i = 0; i < st.live.length; i++) {
          const c = st.live[i];
          if (c.done) continue;
          c.vy += o.gravity * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          if (c.y + st.ch >= floor) {
            c.y = floor - st.ch;
            c.vy = -c.vy * o.restitution;
          }
          if (c.x < -st.cw * 1.2 || c.x > w._cssWidth + st.cw * 0.2) {
            c.done = true;
          } else {
            w._stampSprite(w._faceSprite(c.suit, c.rankIdx), Math.round(c.x), Math.round(c.y));
            allDone = false;
          }
        }
        return allDone;
      },
    },

    // The whole deck blasts outward from the center and tumbles off-screen.
    scatter: {
      trails: false,
      init(w) {
        const st = w._st;
        const cx = (w._cssWidth - st.cw) / 2;
        const cy = (w._cssHeight - st.ch) / 2;
        st.cards = buildDeck(w.options.cards).map((c, i) => {
          const angle = rand(0, Math.PI * 2);
          const v = rand(450, 1300);
          return Object.assign(c, {
            x: cx + rand(-2, 2),
            y: cy + rand(-2, 2),
            vx: Math.cos(angle) * v,
            vy: Math.sin(angle) * v - 200,
            rot: 0,
            vrot: rand(-10, 10),
            delay: i * 0.012,
            live: false,
            done: false,
          });
        });
      },
      update(w, dt) {
        const st = w._st;
        st.t += dt;
        let allDone = true;
        const margin = st.cw * 1.5;
        // Draw the waiting stack first so launched cards fly over it.
        for (let i = st.cards.length - 1; i >= 0; i--) {
          const c = st.cards[i];
          if (!c.live && st.t >= c.delay) c.live = true;
          if (!c.live) w._stampCard(c);
        }
        for (let i = 0; i < st.cards.length; i++) {
          const c = st.cards[i];
          if (c.done) continue;
          allDone = false;
          if (!c.live) continue;
          c.vy += w.options.gravity * 0.5 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vrot * dt;
          if (c.x < -margin || c.x > w._cssWidth + margin ||
              c.y < -margin * 2 || c.y > w._cssHeight + margin) {
            c.done = true;
          } else {
            w._stampCard(c);
          }
        }
        return allDone;
      },
    },

    // Cards tumble down from above, a mix of faces and backs.
    // With { loop: true } fallen cards recycle to the top forever.
    rain: {
      trails: false,
      faceDownRatio: 0.35,
      init(w) {
        const st = w._st;
        const H = w._cssHeight;
        st.cards = buildDeck(w.options.cards).map((c, i) => Object.assign(c, {
          x: rand(0, Math.max(1, w._cssWidth - st.cw)),
          y: -st.ch - rand(0, H * 0.4),
          vy: Math.max(260, H * rand(0.55, 1.05)),
          vx: rand(-30, 30),
          rot: rand(-0.25, 0.25),
          vrot: rand(-0.9, 0.9),
          delay: i * 0.085,
          faceDown: Math.random() < st.faceDownRatio,
          live: false,
          done: false,
        }));
      },
      update(w, dt) {
        const st = w._st;
        st.t += dt;
        let allDone = true;
        for (let i = 0; i < st.cards.length; i++) {
          const c = st.cards[i];
          if (c.done) continue;
          allDone = false;
          if (!c.live) {
            if (st.t >= c.delay) c.live = true;
            else continue;
          }
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vrot * dt;
          if (c.y > w._cssHeight + st.ch) {
            if (w.options.loop) {
              c.x = rand(0, Math.max(1, w._cssWidth - st.cw));
              c.y = -st.ch - rand(0, w._cssHeight * 0.3);
              c.faceDown = Math.random() < st.faceDownRatio;
            } else {
              c.done = true;
              continue;
            }
          }
          w._stampCard(c);
        }
        return allDone;
      },
    },

    // A geyser of cards from the bottom center — confetti-cannon energy.
    fountain: {
      trails: false,
      init(w) {
        const st = w._st;
        const o = w.options;
        const H = w._cssHeight;
        const W = w._cssWidth;
        st.cards = buildDeck(o.cards).map((c, i) => Object.assign(c, {
          x: W / 2 - st.cw / 2 + rand(-st.cw * 0.4, st.cw * 0.4),
          y: H + st.ch * 0.6,
          vx: rand(-1, 1) * Math.min(420, W * 0.28),
          vy: -Math.sqrt(2 * o.gravity * H * rand(0.55, 0.98)),
          rot: 0,
          vrot: rand(-5, 5),
          delay: i * 0.05,
          live: false,
          done: false,
        }));
      },
      update(w, dt) {
        const st = w._st;
        st.t += dt;
        let allDone = true;
        for (let i = 0; i < st.cards.length; i++) {
          const c = st.cards[i];
          if (c.done) continue;
          allDone = false;
          if (!c.live) {
            if (st.t >= c.delay) c.live = true;
            else continue;
          }
          c.vy += w.options.gravity * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vrot * dt;
          if (c.vy > 0 && c.y > w._cssHeight + st.ch * 2) {
            c.done = true;
          } else {
            w._stampCard(c);
          }
        }
        return allDone;
      },
    },

    // Cards spiral out from the center in a widening vortex.
    cyclone: {
      trails: false,
      faceDownRatio: 0.25,
      init(w) {
        const st = w._st;
        st.cx = w._cssWidth / 2;
        st.cy = w._cssHeight / 2;
        st.maxR = Math.hypot(w._cssWidth, w._cssHeight) * 0.55 + st.cw;
        st.rGrow = Math.min(w._cssWidth, w._cssHeight) * 0.22;
        st.cards = buildDeck(w.options.cards).map((c, i) => Object.assign(c, {
          theta0: rand(0, Math.PI * 2),
          delay: i * 0.045,
          faceDown: Math.random() < st.faceDownRatio,
          live: false,
          done: false,
          rot: 0,
          x: 0,
          y: 0,
        }));
      },
      update(w, dt) {
        const st = w._st;
        st.t += dt;
        let allDone = true;
        const omega = 2.6;
        for (let i = 0; i < st.cards.length; i++) {
          const c = st.cards[i];
          if (c.done) continue;
          allDone = false;
          if (!c.live) {
            if (st.t >= c.delay) {
              c.live = true;
              c.t0 = st.t;
            } else {
              continue;
            }
          }
          const age = st.t - c.t0;
          const r = 6 + st.rGrow * age * (1 + age * 0.35);
          const theta = c.theta0 + omega * age;
          c.x = st.cx + Math.cos(theta) * r - st.cw / 2;
          c.y = st.cy + Math.sin(theta) * r - st.ch / 2;
          c.rot = theta + Math.PI / 2;
          if (r > st.maxR) {
            c.done = true;
          } else {
            w._stampCard(c);
          }
        }
        return allDone;
      },
    },
  };

  /* ------------------------------------------------------------------ *
   *  SolitaireVictory                                                             *
   * ------------------------------------------------------------------ */

  class SolitaireVictory {
    constructor(target, options) {
      // new SolitaireVictory({ ... }) → fullscreen overlay with options.
      if (target && typeof target === 'object' && !target.nodeType && options === undefined) {
        options = target;
        target = null;
      }
      let el = typeof target === 'string' ? document.querySelector(target) : target;
      if (typeof target === 'string' && !el) throw new Error('SolitaireVictory: target element not found');

      this._overlay = false;
      this._ownCanvas = false;

      if (!el || el === document.body || el === document.documentElement) {
        // Fullscreen overlay: fixed wrapper on <body>, clicks pass through.
        const wrap = document.createElement('div');
        wrap.className = 'solitaire-victory solitaire-victory--overlay';
        document.body.appendChild(wrap);
        this.host = wrap;
        this._overlay = true;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'solitaire-victory__canvas';
        wrap.appendChild(this.canvas);
        this._ownCanvas = true;
      } else if (el.tagName && el.tagName.toLowerCase() === 'canvas') {
        this.host = el;
        this.canvas = el;
      } else {
        el.classList.add('solitaire-victory');
        this.host = el;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'solitaire-victory__canvas';
        el.appendChild(this.canvas);
        this._ownCanvas = true;
      }

      this.ctx = this.canvas.getContext('2d');
      this.options = Object.assign({}, DEFAULTS, options || {});
      this._st = null;
      this._sprites = null;
      this._spriteKey = '';
      this._playing = false;
      this._paused = false;
      this._raf = null;
      this._loopTimer = null;
      this._resolvePlay = null;
      this._cssWidth = 0;
      this._cssHeight = 0;
      this._dpr = window.devicePixelRatio || 1;

      this._frameBound = this._frame.bind(this);
      this._onResize = this._onResize.bind(this);

      if (typeof ResizeObserver !== 'undefined') {
        this._ro = new ResizeObserver(this._onResize);
        this._ro.observe(this._ownCanvas ? this.host : this.canvas);
      } else {
        window.addEventListener('resize', this._onResize);
      }
      this._resize();

      if (this.options.autoplay) this.play();
    }

    get isPlaying() {
      return this._playing;
    }

    // play() / play('scatter') / play('rain', { loop: true }) / play({ ... })
    // Resolves 'complete' when the run ends, or 'stopped' if interrupted.
    play(effect, overrides) {
      if (effect && typeof effect === 'object') {
        overrides = effect;
        effect = null;
      }
      const patch = Object.assign({}, overrides || {}, effect ? { effect } : {});
      Object.assign(this.options, patch);
      if (!EFFECTS[this.options.effect]) {
        throw new Error(`SolitaireVictory: unknown effect "${this.options.effect}"`);
      }
      this.stop();
      this._playing = true;
      this._paused = false;
      const promise = new Promise((res) => {
        this._resolvePlay = res;
      });
      this._startEffect();
      return promise;
    }

    pause() {
      if (!this._playing || this._paused) return;
      this._paused = true;
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = null;
      }
      if (this._loopTimer) {
        clearTimeout(this._loopTimer);
        this._loopTimer = null;
        this._loopPending = true;
      }
    }

    resume() {
      if (!this._playing || !this._paused) return;
      this._paused = false;
      if (this._loopPending) {
        this._loopPending = false;
        this._startEffect();
        return;
      }
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._frameBound);
    }

    // Halt and wipe the canvas (trails included).
    stop() {
      const wasPlaying = this._playing;
      this._playing = false;
      this._paused = false;
      this._loopPending = false;
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = null;
      }
      if (this._loopTimer) {
        clearTimeout(this._loopTimer);
        this._loopTimer = null;
      }
      if (this._resolvePlay) {
        const res = this._resolvePlay;
        this._resolvePlay = null;
        res('stopped');
      }
      if (wasPlaying || this._st) {
        this._st = null;
        this._paintBackdrop();
      }
    }

    // Wipe accumulated trails without ending the run.
    clear() {
      this._paintBackdrop();
      if (this._playing && this._st && this._st.effect === 'bounce') {
        EFFECTS.bounce._paintPiles(this);
      }
    }

    setOptions(patch) {
      const restartKeys = ['effect', 'cards', 'cardWidth', 'piles', 'trails',
        'background', 'backColor', 'faceDownRatio'];
      const needsRestart = this._playing &&
        Object.keys(patch || {}).some((k) => restartKeys.indexOf(k) !== -1 && patch[k] !== this.options[k]);
      Object.assign(this.options, patch || {});
      if (needsRestart) this._startEffect();
    }

    resize() {
      this._resize(true);
    }

    destroy() {
      this.stop();
      if (this._ro) this._ro.disconnect();
      else window.removeEventListener('resize', this._onResize);
      if (this._overlay) {
        this.host.remove();
      } else if (this._ownCanvas) {
        this.canvas.remove();
        this.host.classList.remove('solitaire-victory');
      }
      this._sprites = null;
    }

    /* ---------------- internals ---------------- */

    _onResize() {
      this._resize();
    }

    _resize(force) {
      const box = (this._ownCanvas ? this.host : this.canvas).getBoundingClientRect();
      let w = Math.max(1, Math.floor(box.width));
      let h = Math.max(1, Math.floor(box.height));
      if (h < 8) h = 240; // raw <div> hosts often report 0 height
      const dpr = window.devicePixelRatio || 1;
      if (!force && w === this._cssWidth && h === this._cssHeight && dpr === this._dpr) return;
      this._cssWidth = w;
      this._cssHeight = h;
      this._dpr = dpr;
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Resizing wipes the canvas — repaint, and let the effect re-anchor.
      this._paintBackdrop();
      if (this._st) {
        const eff = EFFECTS[this._st.effect];
        if (eff.onResize) eff.onResize(this);
      }
    }

    _paintBackdrop() {
      const bg = this.options.background;
      if (!bg || bg === 'transparent') {
        this.ctx.clearRect(0, 0, this._cssWidth, this._cssHeight);
      } else {
        this.ctx.fillStyle = bg;
        this.ctx.fillRect(0, 0, this._cssWidth, this._cssHeight);
      }
    }

    _ensureSprites() {
      const o = this.options;
      const cw = Math.max(24, Math.round(o.cardWidth));
      const key = `${cw}|${this._dpr}|${o.backColor}`;
      if (this._sprites && this._spriteKey === key) return;
      const ch = Math.round(cw * CARD_RATIO);
      const dpr = this._dpr;
      const make = (draw) => {
        const c = document.createElement('canvas');
        c.width = Math.ceil(cw * dpr);
        c.height = Math.ceil(ch * dpr);
        const cx = c.getContext('2d');
        cx.scale(dpr, dpr);
        draw(cx);
        return c;
      };
      const faces = [];
      for (let s = 0; s < 4; s++) {
        faces.push([]);
        for (let r = 0; r < 13; r++) {
          faces[s].push(make((cx) => drawCardFace(cx, cw, ch, s, r)));
        }
      }
      this._sprites = {
        faces,
        back: make((cx) => drawCardBack(cx, cw, ch, o.backColor)),
        cw,
        ch,
      };
      this._spriteKey = key;
    }

    _faceSprite(suit, rankIdx) {
      return this._sprites.faces[suit][rankIdx];
    }

    _stampSprite(sprite, x, y) {
      this.ctx.drawImage(sprite, x, y, this._sprites.cw, this._sprites.ch);
    }

    _stampCard(c) {
      const sp = this._sprites;
      const sprite = c.faceDown ? sp.back : sp.faces[c.suit][c.rankIdx];
      if (c.rot) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(c.x + sp.cw / 2, c.y + sp.ch / 2);
        ctx.rotate(c.rot);
        ctx.drawImage(sprite, -sp.cw / 2, -sp.ch / 2, sp.cw, sp.ch);
        ctx.restore();
      } else {
        this.ctx.drawImage(sprite, Math.round(c.x), Math.round(c.y), sp.cw, sp.ch);
      }
    }

    _startEffect() {
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = null;
      }
      if (this._loopTimer) {
        clearTimeout(this._loopTimer);
        this._loopTimer = null;
      }
      const o = this.options;
      const eff = EFFECTS[o.effect];
      this._ensureSprites();
      this._st = {
        effect: o.effect,
        t: 0,
        cw: this._sprites.cw,
        ch: this._sprites.ch,
        trails: o.trails != null ? !!o.trails : !!eff.trails,
        faceDownRatio: o.faceDownRatio != null ? o.faceDownRatio : (eff.faceDownRatio || 0),
        live: [],
        cards: [],
      };
      this._paintBackdrop();
      eff.init(this);
      this._last = performance.now();
      this._raf = requestAnimationFrame(this._frameBound);
    }

    _frame(now) {
      this._raf = null;
      if (!this._playing || this._paused) return;
      let dt = Math.min(0.05, Math.max(0, (now - this._last) / 1000));
      this._last = now;
      dt *= Math.max(0.05, this.options.speed);

      const st = this._st;
      const eff = EFFECTS[st.effect];
      if (!st.trails) this._paintBackdrop();
      const done = eff.update(this, dt);

      if (done) {
        const o = this.options;
        if (typeof o.onComplete === 'function') {
          try {
            o.onComplete({ effect: st.effect, willLoop: !!o.loop });
          } catch (e) { /* user callback — never break the loop */ }
        }
        if (o.loop) {
          this._loopTimer = setTimeout(() => {
            this._loopTimer = null;
            if (this._playing && !this._paused) this._startEffect();
            else if (this._paused) this._loopPending = true;
          }, 600);
        } else {
          this._playing = false;
          const res = this._resolvePlay;
          this._resolvePlay = null;
          if (res) res('complete');
        }
        return;
      }
      this._raf = requestAnimationFrame(this._frameBound);
    }
  }

  // One-liner celebration: fullscreen overlay, play once, fade out, clean up.
  //   SolitaireVictory.celebrate();                          // classic bounce
  //   SolitaireVictory.celebrate({ effect: 'scatter' });     // any effect/options
  SolitaireVictory.celebrate = function (options) {
    const opts = Object.assign({}, options || {}, { loop: false, autoplay: false });
    const holdMs = opts.holdMs != null ? opts.holdMs : 1000;
    delete opts.holdMs;
    const inst = new SolitaireVictory(null, opts);
    return inst.play().then((result) => new Promise((resolve) => {
      setTimeout(() => {
        inst.host.style.transition = 'opacity 500ms ease';
        inst.host.style.opacity = '0';
        setTimeout(() => {
          inst.destroy();
          resolve(result);
        }, 520);
      }, holdMs);
    }));
  };

  SolitaireVictory.EFFECTS = Object.keys(EFFECTS);
  return SolitaireVictory;
});
