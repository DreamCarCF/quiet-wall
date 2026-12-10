(function () {
  const leafColors = ['#c4533a', '#d4894a', '#e2c56a', '#8d4a32', '#a33b32', '#c97a4a'];

  function mount(canvas, options) {
    const ctx = canvas.getContext('2d');
    const desktop = Boolean(options && options.desktop);
    const edgeBand = 48;
    let scene = 'off';
    let wind = 0;
    let density = 1;
    let running = true;
    let raf = 0;
    let last = 0;
    let clock = 0;
    let viewW = 0;
    let viewH = 0;
    let sidebarWidth = 210;
    let ledge = [];
    const air = [];
    const splashes = [];
    const beads = [];
    const drips = [];
    const falls = [];
    const flakes = [];
    const leaves = [];
    const motes = [];
    const bokeh = [];
    const bits = [];
    const grounds = [];
    let layout = {windows: [], dock: null, top: 0};
    let surfacesDirty = true;
    let janitor = null;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.55 : 1;

    function rand(min, max) { return min + Math.random() * (max - min); }
    function breeze() { return (22 + wind * 16) * (reduce < 1 ? 0.6 : 1); }

    function edgeAt(x) {
      if (desktop) {
        if (x <= edgeBand) return 'left';
        if (x >= viewW - edgeBand) return 'right';
        return '';
      }
      return x >= 0 && x <= sidebarWidth ? 'left' : '';
    }

    function measure() {
      const aside = desktop ? null : document.querySelector('aside');
      if (aside) sidebarWidth = aside.getBoundingClientRect().width || sidebarWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (w !== viewW || h !== viewH) surfacesDirty = true;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewW = w;
      viewH = h;
      const step = 34;
      const need = Math.max(1, Math.ceil(w / step));
      if (ledge.length !== need) {
        const next = [];
        for (let i = 0; i < need; i++) {
          const x = step * i + step / 2;
          const prev = ledge.find(cell => Math.abs(cell.x - x) < step);
          next.push({x, mass: prev ? prev.mass : 0});
        }
        ledge = next;
      }
      if (surfacesDirty) rebuildGrounds();
    }

    function reset() {
      air.length = 0;
      splashes.length = 0;
      beads.length = 0;
      drips.length = 0;
      falls.length = 0;
      flakes.length = 0;
      leaves.length = 0;
      motes.length = 0;
      bokeh.length = 0;
      for (const cell of ledge) cell.mass = 0;
      bits.length = 0;
      janitor = null;
      for (const ground of grounds) for (const cell of ground.cells) cell.mass = 0;
    }

    function clear() {
      measure();
      ctx.clearRect(0, 0, viewW, viewH);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function start() {
      if (raf || !running || scene === 'off') return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function nearest(x) {
      let best = ledge[0];
      let dist = Infinity;
      for (const cell of ledge) {
        const gap = Math.abs(cell.x - x);
        if (gap < dist) { dist = gap; best = cell; }
      }
      return best;
    }

    function addMass(x, amount, limit, overflow) {
      const cell = nearest(x);
      if (!cell) return;
      if (!desktop) {
        const poured = window.QUIET_ATMOSPHERE.pour(cell.mass, amount, limit);
        cell.mass = poured.mass;
        if (poured.overflow) overflow(cell.x);
        return;
      }
      const before = cell.mass;
      cell.mass = Math.min(limit, before + amount);
      if (before < limit && cell.mass >= limit) overflow(cell.x);
    }

    function cellsAlong(x, w, prev) {
      const count = Math.max(1, Math.ceil(w / 28));
      const cells = [];
      for (let i = 0; i < count; i++) {
        const cx = x + (i + 0.5) * (w / count);
        let mass = 0;
        if (prev) {
          let best = null;
          let dist = 30;
          for (const cell of prev.cells) {
            const gap = Math.abs(cell.x - cx);
            if (gap < dist) { dist = gap; best = cell; }
          }
          if (best) {
            mass = best.mass;
            best.mass = 0;
          }
        }
        cells.push({x: cx, mass});
      }
      return cells;
    }

    function takeGround(role, x, y, w) {
      let best = -1;
      let score = 140;
      for (let i = 0; i < grounds.length; i++) {
        const ground = grounds[i];
        if (ground.used || ground.role !== role) continue;
        const gap = Math.hypot((ground.x + ground.w / 2) - (x + w / 2), ground.y - y);
        if (gap < score) { score = gap; best = i; }
      }
      if (best < 0) return null;
      grounds[best].used = true;
      return grounds[best];
    }

    function pushGround(role, x, y, w) {
      const prev = takeGround(role, x, y, w);
      return {
        role, x, y, w,
        cells: cellsAlong(x, Math.max(8, w), prev),
        leftLip: prev ? prev.leftLip || 0 : 0,
        rightLip: prev ? prev.rightLip || 0 : 0,
        snowWait: prev && prev.snowWait ? prev.snowWait : rand(2.2, 6)
      };
    }

    function rebuildGrounds() {
      if (viewW < 10 || viewH < 10) return;
      surfacesDirty = false;
      for (const ground of grounds) ground.used = false;
      const next = [];
      const dock = layout.dock;
      if (dock && dock.side === 'bottom') next.push(pushGround('dock', dock.x, dock.y, dock.w));
      else if (dock && dock.side === 'top') next.push(pushGround('dock', dock.x, dock.y + dock.h, dock.w));
      const dockBottom = dock && dock.side === 'bottom';
      if (!dockBottom) next.push(pushGround('floor', 0, Math.max(0, viewH - 2), viewW));
      else {
        if (dock.x > 6) next.push(pushGround('floor', 0, Math.max(0, viewH - 2), dock.x));
        const right = dock.x + dock.w;
        if (right < viewW - 6) next.push(pushGround('floor', right, Math.max(0, viewH - 2), viewW - right));
      }
      for (const win of layout.windows) {
        if (win.w < 40) continue;
        next.push(pushGround('win-top', win.x, win.y, win.w));
        next.push(pushGround('win-bottom', win.x, win.y + win.h, win.w));
      }
      grounds.length = 0;
      for (const ground of next) grounds.push(ground);
    }

    function pileLimit(kind) { return kind === 'snow' ? 48 : 26; }

    function addPile(ground, x, amount, kind) {
      if (!ground) return;
      if (ground.role === 'win-top') return addLedge(ground, x, amount, kind);
      let best = ground.cells[0];
      let dist = Infinity;
      for (const cell of ground.cells) {
        const gap = Math.abs(cell.x - x);
        if (gap < dist) { dist = gap; best = cell; }
      }
      if (!best) return;
      const limit = pileLimit(kind);
      const before = best.mass;
      best.mass = Math.min(limit, before + amount);
      if (before < limit && best.mass >= limit) spill(best.x, ground.y, kind);
    }

    function addLedge(ground, x, amount, kind) {
      const cells = ground.cells;
      if (!cells.length || amount <= 0) return;
      const limit = pileLimit(kind);
      let index = 0;
      let dist = Infinity;
      for (let i = 0; i < cells.length; i++) {
        const gap = Math.abs(cells[i].x - x);
        if (gap < dist) { dist = gap; index = i; }
      }
      const room = Math.max(0, limit - cells[index].mass);
      const take = Math.min(room, amount);
      cells[index].mass += take;
      let pool = amount - take;
      let left = index;
      let right = index;
      while (pool > 0.0001 && (left > 0 || right < cells.length - 1)) {
        const canLeft = left > 0;
        const canRight = right < cells.length - 1;
        const share = pool / ((canLeft ? 1 : 0) + (canRight ? 1 : 0));
        let used = 0;
        if (canLeft) {
          left -= 1;
          const space = Math.max(0, limit - cells[left].mass);
          const bite = Math.min(space, share);
          cells[left].mass += bite;
          used += bite;
        }
        if (canRight) {
          right += 1;
          const space = Math.max(0, limit - cells[right].mass);
          const bite = Math.min(space, share);
          cells[right].mass += bite;
          used += bite;
        }
        if (used <= 0.0001) break;
        pool -= used;
      }
      if (pool > 0) {
        ground.leftLip = (ground.leftLip || 0) + pool * 0.5;
        ground.rightLip = (ground.rightLip || 0) + pool * 0.5;
      }
    }

    function ledgeMark(kind) { return kind === 'snow' ? 2.8 : 1.7; }

    function ledgeFull(ground, kind) {
      const mark = ledgeMark(kind);
      let peak = 0;
      let loaded = 0;
      for (const cell of ground.cells) {
        if (cell.mass > peak) peak = cell.mass;
        if (cell.mass >= mark * 0.55) loaded += 1;
      }
      return peak >= mark && loaded >= Math.min(ground.cells.length, 3);
    }

    function levelLedge(ground) {
      const cells = ground.cells;
      for (let i = 0; i < cells.length - 1; i++) {
        const flow = (cells[i].mass - cells[i + 1].mass) * 0.05;
        cells[i].mass -= flow;
        cells[i + 1].mass += flow;
      }
    }

    function bleedToEaves(ground, kind) {
      const mark = ledgeMark(kind);
      for (const cell of ground.cells) {
        const extra = cell.mass - mark;
        if (extra <= 0.04) continue;
        const flow = extra * 0.018;
        cell.mass -= flow;
        ground.leftLip = Math.min(5, (ground.leftLip || 0) + flow * 0.5);
        ground.rightLip = Math.min(5, (ground.rightLip || 0) + flow * 0.5);
      }
    }

    function shaveEnd(ground, side, amount) {
      const cells = ground.cells;
      const indexes = side === 'left'
        ? [0, 1, 2]
        : [cells.length - 1, cells.length - 2, cells.length - 3];
      let left = amount;
      for (const index of indexes) {
        const cell = cells[index];
        if (!cell || left <= 0) break;
        const take = Math.min(cell.mass * 0.62, left);
        cell.mass = Math.max(0, cell.mass - take);
        left -= take;
      }
    }

    function edgePoint(ground, side) {
      const dir = side === 'left' ? -1 : 1;
      const x = side === 'left' ? ground.x : ground.x + ground.w;
      return {x: x + dir * 4, y: ground.y + 14, dir};
    }

    function spawnStream(ground, side) {
      if (falls.length > 170) return;
      const tip = edgePoint(ground, side);
      falls.push({
        x: tip.x + tip.dir * rand(0, 3),
        y: tip.y,
        vx: tip.dir * rand(16, 42),
        vy: rand(18, 48),
        r: rand(1.25, 2.35),
        kind: 'rain',
        mode: 'stream',
        seed: rand(0, 10),
        skipY: ground.y
      });
    }

    function spawnChunk(ground, side) {
      if (falls.length > 150) return;
      const tip = edgePoint(ground, side);
      const r = rand(11, 18);
      falls.push({
        x: tip.x - tip.dir * rand(2, 10),
        y: ground.y - rand(1, 4),
        vx: tip.dir * rand(12, 38),
        vy: rand(6, 28),
        r,
        kind: 'snow',
        mode: 'chunk',
        rot: rand(-0.5, 0.5),
        vr: rand(-1.6, 1.6),
        seed: rand(0, 10),
        skipY: ground.y
      });
      for (let i = 0; i < 4; i++) {
        falls.push({
          x: tip.x + rand(-8, 8),
          y: ground.y + rand(-2, 6),
          vx: tip.dir * rand(10, 48) + rand(-16, 16),
          vy: rand(-8, 36),
          r: rand(1.5, 3.1),
          kind: 'snow',
          mode: 'crumb',
          seed: rand(0, 10),
          skipY: ground.y
        });
      }
      shaveEnd(ground, side, rand(4.5, 9));
      splash(tip.x, ground.y, 'snow');
    }

    function crossed(x, y0, y1) {
      let best = null;
      for (const ground of grounds) {
        if (ground.role === 'win-bottom') continue;
        if (x < ground.x - 4 || x > ground.x + ground.w + 4) continue;
        if (y0 < ground.y && y1 >= ground.y && (!best || ground.y < best.y)) best = ground;
      }
      return best;
    }

    function floorAt(x) {
      let best = null;
      for (const ground of grounds) {
        if (ground.role !== 'dock' && ground.role !== 'floor') continue;
        if (x < ground.x || x > ground.x + ground.w) continue;
        if (!best || ground.y < best.y) best = ground;
      }
      return best;
    }

    function cling(x, y) {
      for (const win of layout.windows) {
        if (y < win.y + 8 || y > win.y + win.h - 6) continue;
        if (Math.abs(x - win.x) <= 16) return {x: win.x + 3, land: win.y + win.h};
        if (Math.abs(x - (win.x + win.w)) <= 16) return {x: win.x + win.w - 3, land: win.y + win.h};
      }
      const dock = layout.dock;
      if (dock && (dock.side === 'left' || dock.side === 'right')) {
        const inner = dock.side === 'left' ? dock.x + dock.w : dock.x;
        if (y > dock.y + 8 && y < dock.y + dock.h - 6 && Math.abs(x - inner) <= 16) return {x: inner, land: dock.y + dock.h};
      }
      return null;
    }

    function covered(x, y) {
      for (const win of layout.windows) {
        if (x > win.x + 20 && x < win.x + win.w - 20 && y > win.y + 18 && y < win.y + win.h - 14) return true;
      }
      return false;
    }

    function landDrop(x, y, kind, amount) {
      splash(x, y, kind);
      addPile(groundNear(x, y) || floorAt(x), x, amount, kind);
    }

    function groundNear(x, y) {
      let best = null;
      let dist = 22;
      for (const ground of grounds) {
        if (x < ground.x - 8 || x > ground.x + ground.w + 8) continue;
        const gap = Math.abs(ground.y - y);
        if (gap < dist) { dist = gap; best = ground; }
      }
      return best;
    }

    function splash(x, y, kind) {
      if (splashes.length > (desktop ? 80 : 28)) return;
      const snow = kind === 'snow';
      const jets = [];
      const count = snow ? 5 : 7;
      for (let i = 0; i < count; i++) {
        const spread = (i / (count - 1) - 0.5) * 2.4;
        jets.push({x, y, vx: spread * (snow ? 28 : 78) + breeze() * 0.05, vy: rand(snow ? 16 : 30, snow ? 50 : 110), r: snow ? rand(1.2, 2.2) : rand(0.6, 1.3)});
      }
      splashes.push({x, y, age: 0, life: snow ? 0.75 : 0.46, jets, kind, ring: 1});
    }

    function bead(x, y, kind) {
      if (beads.length > (desktop ? 140 : 42)) return null;
      const snow = kind === 'snow';
      const side = edgeAt(x) || (desktop && x > viewW / 2 ? 'right' : 'left');
      const band = desktop ? edgeBand : sidebarWidth;
      const right = side === 'right';
      const minX = right ? viewW - band + 4 : 6;
      const maxX = right ? viewW - 4 : Math.max(10, band - 4);
      const made = {
        x: Math.max(minX, Math.min(maxX, x)),
        y,
        edge: right ? viewW - rand(6, 18) : (desktop ? rand(6, 18) : band - rand(4, 16)),
        minX,
        maxX,
        r: snow ? rand(2.2, 4.2) : rand(1.15, 2.5),
        vy: snow ? rand(8, 20) : rand(16, 42),
        seed: rand(0, 10),
        kind,
        landY: 0
      };
      beads.push(made);
      return made;
    }

    function drip(x, kind, y) {
      if (drips.length > (desktop ? 36 : 16)) return;
      drips.push({x, y: y == null ? 3 : y, vy: rand(30, 70), r: kind === 'snow' ? rand(2.4, 4) : rand(1.3, 2.2), seed: rand(0, 10), kind, trail: []});
    }

    function spill(x, y, kind) {
      splash(x, y, kind);
      drip(x, kind, y + 2);
    }

    function release(x, kind) {
      splash(x, kind === 'snow' ? 6 : 2, kind);
      if (edgeAt(x)) bead(x, 6, kind);
      else drip(x, kind);
    }

    function spawnAir(kind) {
      const snow = kind === 'snow';
      air.push({
        x: rand(-20, viewW + 20),
        y: rand(-80, 0),
        len: snow ? rand(2, 5) : rand(12, 28),
        speed: (snow ? rand(28, 70) : rand(520, 980)) * reduce,
        w: snow ? rand(1.4, 3.2) : rand(0.7, 1.5),
        a: snow ? rand(0.45, 0.9) : rand(0.28, 0.62),
        kind,
        impact: Math.random() < (snow ? 0.34 : 0.3),
        phase: rand(0, Math.PI * 2),
        r: rand(1.2, 3.4)
      });
    }

    function seedRain(kind, count) {
      for (let i = 0; i < count; i++) {
        spawnAir(kind);
        air[air.length - 1].y = rand(0, viewH);
      }
    }

    function drawWash(color, height) {
      const wash = ctx.createLinearGradient(0, 0, 0, height);
      wash.addColorStop(0, color);
      wash.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, viewW, height);
    }

    function drawLedge(kind) {
      for (const cell of ledge) {
        if (cell.mass < 0.04) continue;
        const snow = kind === 'snow';
        const r = (snow ? 6.5 : 3.4) * Math.sqrt(cell.mass);
        const base = desktop ? (layout.top || 0) : 0;
        const y = base + (snow ? r * 0.45 : r * 0.85);
        const g = ctx.createRadialGradient(cell.x - r * 0.3, y - r * 0.4, r * 0.15, cell.x, y, r);
        if (snow) {
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.7, 'rgba(214,228,236,0.8)');
          g.addColorStop(1, 'rgba(186,206,216,0)');
        } else {
          g.addColorStop(0, 'rgba(255,255,255,0.95)');
          g.addColorStop(0.45, 'rgba(176,206,216,0.72)');
          g.addColorStop(1, 'rgba(150,186,198,0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cell.x, y, r * (snow ? 1.3 : 0.85), r, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawSplash(item, dt) {
      item.age += dt;
      const t = item.age / item.life;
      if (t >= 1) return false;
      const snow = item.kind === 'snow';
      ctx.strokeStyle = snow ? `rgba(236,244,248,${0.7 * (1 - t)})` : `rgba(186,214,224,${0.75 * (1 - t)})`;
      ctx.lineWidth = snow ? 2 : 1;
      ctx.beginPath();
      ctx.ellipse(item.x, item.y + 1, item.ring + t * (snow ? 10 : 16), t * (snow ? 3 : 5) + 1, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (const jet of item.jets) {
        jet.vy += (snow ? 40 : 520) * dt;
        jet.x += jet.vx * dt;
        jet.y += jet.vy * dt;
        ctx.fillStyle = snow ? `rgba(255,255,255,${0.85 * (1 - t)})` : `rgba(210,230,238,${0.9 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(jet.x, jet.y, jet.r * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      return true;
    }

    function teardrop(x, y, r, kind) {
      const snow = kind === 'snow';
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.45, r * 0.1, x, y, r * 1.4);
      if (snow) {
        g.addColorStop(0, 'rgba(255,255,255,0.98)');
        g.addColorStop(0.6, 'rgba(226,236,242,0.9)');
        g.addColorStop(1, 'rgba(190,208,216,0.05)');
      } else {
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.42, 'rgba(186,214,224,0.78)');
        g.addColorStop(1, 'rgba(140,176,190,0.05)');
      }
      ctx.fillStyle = g;
      ctx.beginPath();
      if (snow) ctx.arc(x, y, r, 0, Math.PI * 2);
      else {
        ctx.moveTo(x, y - r * 1.7);
        ctx.bezierCurveTo(x + r, y - r * 0.4, x + r * 0.85, y + r * 0.85, x, y + r);
        ctx.bezierCurveTo(x - r * 0.85, y + r * 0.85, x - r, y - r * 0.4, x, y - r * 1.7);
      }
      ctx.fill();
    }

    function stepBeads(dt, kind) {
      const snow = kind === 'snow';
      for (let i = beads.length - 1; i >= 0; i--) {
        const drop = beads[i];
        drop.vy += (snow ? 18 : 90) * dt;
        drop.vy *= snow ? 0.99 : 0.985;
        drop.y += drop.vy * dt;
        drop.x += Math.sin(drop.y * 0.045 + drop.seed) * (snow ? 0.25 : 0.45);
        drop.x += (drop.edge - drop.x) * (snow ? 0.01 : 0.03);
        drop.x = Math.max(drop.minX || 6, Math.min(drop.maxX || sidebarWidth - 4, drop.x));
        const land = drop.landY || (desktop ? (floorAt(drop.x) ? floorAt(drop.x).y : viewH - 2) : viewH + 12);
        if (drop.y >= land) {
          if (desktop) landDrop(drop.x, land, drop.kind, drop.kind === 'snow' ? 0.16 : 0.12);
          beads.splice(i, 1);
          continue;
        }
        teardrop(drop.x, drop.y, drop.r, drop.kind);
      }
    }

    function stepDrips(dt) {
      for (let i = drips.length - 1; i >= 0; i--) {
        const drop = drips[i];
        const snow = drop.kind === 'snow';
        drop.vy += (snow ? 28 : 240) * dt;
        drop.y += drop.vy * dt;
        drop.x += Math.sin(drop.y * 0.02 + drop.seed) * 0.45;
        drop.trail.push({x: drop.x, y: drop.y});
        if (drop.trail.length > 7) drop.trail.shift();
        ctx.strokeStyle = snow ? 'rgba(255,255,255,0.35)' : 'rgba(176,206,216,0.35)';
        ctx.lineWidth = drop.r * 0.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        drop.trail.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        ctx.stroke();
        teardrop(drop.x, drop.y, drop.r, drop.kind);
        const hit = desktop ? crossed(drop.x, drop.y - drop.vy * dt, drop.y) : null;
        if (hit) {
          splash(hit.x ? drop.x : drop.x, hit.y, drop.kind);
          addPile(hit, drop.x, snow ? 0.2 : 0.16, drop.kind);
          drips.splice(i, 1);
        } else if (drop.y > viewH + 20) {
          if (desktop) landDrop(drop.x, viewH - 2, drop.kind, snow ? 0.16 : 0.12);
          drips.splice(i, 1);
        }
      }
    }

    function crossedBelow(x, y0, y1, skipY) {
      let best = null;
      for (const ground of grounds) {
        if (ground.role === 'win-bottom') continue;
        if (Math.abs(ground.y - skipY) < 12) continue;
        if (x < ground.x - 8 || x > ground.x + ground.w + 8) continue;
        if (y0 < ground.y && y1 >= ground.y && (!best || ground.y < best.y)) best = ground;
      }
      return best;
    }

    function drawStreamDrop(drop) {
      const tail = Math.min(22, 6 + drop.vy * 0.018);
      const g = ctx.createLinearGradient(drop.x, drop.y - tail, drop.x, drop.y + drop.r);
      g.addColorStop(0, 'rgba(186,214,224,0)');
      g.addColorStop(0.4, 'rgba(206,226,234,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0.92)');
      ctx.strokeStyle = g;
      ctx.lineWidth = drop.r * 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(drop.x - drop.vx * 0.012, drop.y - tail);
      ctx.lineTo(drop.x, drop.y);
      ctx.stroke();
      teardrop(drop.x, drop.y, drop.r, 'rain');
    }

    function drawChunk(drop) {
      ctx.save();
      ctx.translate(drop.x, drop.y);
      ctx.rotate(drop.rot || 0);
      ctx.shadowColor = 'rgba(24,52,72,0.28)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      const g = ctx.createLinearGradient(0, -drop.r, 0, drop.r);
      g.addColorStop(0, 'rgba(255,255,255,0.98)');
      g.addColorStop(0.55, 'rgba(236,246,250,0.96)');
      g.addColorStop(1, 'rgba(168,206,220,0.94)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-drop.r * 0.15, -drop.r * 0.82);
      ctx.bezierCurveTo(drop.r * 0.85, -drop.r * 0.66, drop.r * 1.02, drop.r * 0.12, drop.r * 0.32, drop.r * 0.72);
      ctx.bezierCurveTo(0, drop.r * 1.02, -drop.r * 0.72, drop.r * 0.82, -drop.r * 0.82, drop.r * 0.12);
      ctx.bezierCurveTo(-drop.r, -drop.r * 0.48, -drop.r * 0.66, -drop.r * 0.92, -drop.r * 0.15, -drop.r * 0.82);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.ellipse(-drop.r * 0.22, -drop.r * 0.26, drop.r * 0.26, drop.r * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawSpouts(kind) {
      for (const ground of grounds) {
        if (ground.role !== 'win-top') continue;
        for (const side of ['left', 'right']) {
          if (!ground[side === 'left' ? 'pourLeft' : 'pourRight']) continue;
          const tip = edgePoint(ground, side);
          const g = ctx.createLinearGradient(tip.x, ground.y - 4, tip.x, tip.y + 8);
          if (kind === 'snow') {
            g.addColorStop(0, 'rgba(255,255,255,0.95)');
            g.addColorStop(1, 'rgba(186,214,226,0.2)');
          } else {
            g.addColorStop(0, 'rgba(236,246,250,0.15)');
            g.addColorStop(0.35, 'rgba(210,230,238,0.82)');
            g.addColorStop(1, 'rgba(255,255,255,0.15)');
          }
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(tip.x - tip.dir * 8, ground.y - 1);
          ctx.quadraticCurveTo(tip.x + tip.dir * 2, ground.y + 6, tip.x, tip.y - 2);
          ctx.quadraticCurveTo(tip.x + tip.dir * 7, tip.y + 6, tip.x + tip.dir * 2, tip.y + 10);
          ctx.quadraticCurveTo(tip.x - tip.dir * 4, ground.y + 12, tip.x - tip.dir * 10, ground.y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    function stepEaves(dt, kind) {
      const snow = kind === 'snow';
      for (const ground of grounds) {
        if (ground.role !== 'win-top') continue;
        ground.pourLeft = false;
        ground.pourRight = false;
        levelLedge(ground);
        bleedToEaves(ground, kind);
        const full = ledgeFull(ground, kind);
        if (full) {
          const feed = dt * (snow ? 0.22 : 1.6) * reduce;
          ground.leftLip = (ground.leftLip || 0) + feed;
          ground.rightLip = (ground.rightLip || 0) + feed;
        }
        if (snow) {
          const lip = (ground.leftLip || 0) + (ground.rightLip || 0);
          if (full || lip > 0.8) ground.snowWait -= dt;
          if (ground.snowWait > 0 || (!full && lip < 1.2)) continue;
          const side = Math.random() < 0.5 ? 'left' : 'right';
          spawnChunk(ground, side);
          ground[side === 'left' ? 'pourLeft' : 'pourRight'] = true;
          if (full && Math.random() < 0.22) {
            const other = side === 'left' ? 'right' : 'left';
            spawnChunk(ground, other);
            ground[other === 'left' ? 'pourLeft' : 'pourRight'] = true;
          }
          ground.leftLip = Math.max(0, (ground.leftLip || 0) - 1.4);
          ground.rightLip = Math.max(0, (ground.rightLip || 0) - 1.4);
          ground.snowWait = rand(3.4, 7.2);
          continue;
        }
        for (const side of ['left', 'right']) {
          const key = side === 'left' ? 'leftLip' : 'rightLip';
          const lip = ground[key] || 0;
          if (!full && lip < 0.08) continue;
          const accKey = side === 'left' ? 'leftAcc' : 'rightAcc';
          const rate = (full ? 14 : 7) * reduce * Math.min(1.4, 0.45 + lip);
          ground[accKey] = (ground[accKey] || 0) + dt * rate;
          let spawned = false;
          while (ground[accKey] >= 1) {
            ground[accKey] -= 1;
            spawnStream(ground, side);
            spawned = true;
          }
          if (spawned) {
            ground[key] = Math.max(0, lip - dt * 2.4);
            ground[side === 'left' ? 'pourLeft' : 'pourRight'] = true;
            if (full) shaveEnd(ground, side, dt * 0.05);
          }
        }
      }
    }

    function stepFalls(dt) {
      for (let i = falls.length - 1; i >= 0; i--) {
        const drop = falls[i];
        const prev = drop.y;
        const snow = drop.kind === 'snow';
        drop.vy += (drop.mode === 'stream' ? 1360 : drop.mode === 'chunk' ? 760 : 680) * dt;
        drop.vx *= drop.mode === 'stream' ? 0.986 : 0.994;
        drop.x += drop.vx * dt;
        drop.y += drop.vy * dt;
        if (drop.rot != null) drop.rot += (drop.vr || 0) * dt;
        const hit = desktop ? crossedBelow(drop.x, prev, drop.y, drop.skipY || 0) : null;
        if (hit && drop.y > (drop.skipY || 0) + 16) {
          splash(drop.x, hit.y, drop.kind);
          const amount = drop.mode === 'chunk' ? Math.min(7, drop.r * 0.38) : drop.mode === 'crumb' ? 0.14 : 0.07;
          addPile(hit, drop.x, amount, drop.kind);
          falls.splice(i, 1);
          continue;
        }
        if (drop.y > viewH + 36 || drop.x < -40 || drop.x > viewW + 40) {
          if (desktop && drop.y > viewH) landDrop(drop.x, viewH - 2, drop.kind, drop.mode === 'chunk' ? 1.2 : 0.06);
          falls.splice(i, 1);
          continue;
        }
        if (drop.mode === 'chunk') drawChunk(drop);
        else if (drop.mode === 'stream') drawStreamDrop(drop);
        else teardrop(drop.x, drop.y, drop.r, 'snow');
      }
    }

    function stepSplashes(dt) {
      for (let i = splashes.length - 1; i >= 0; i--) if (!drawSplash(splashes[i], dt)) splashes.splice(i, 1);
    }

    function stepPrecip(dt, kind) {
      const snow = kind === 'snow';
      const cover = desktop ? Math.min(2.2, Math.max(1, viewW / 1400)) : 1;
      const cap = Math.round((snow ? 90 : 150) * density * reduce * cover);
      const limit = snow ? (desktop ? 18 : 1.25) : (desktop ? 14 : 1.05);
      const gain = snow ? (desktop ? 0.11 : 0.18) : (desktop ? 0.09 : 0.26);
      if (air.length < cap && Math.random() < (snow ? 0.55 : 0.85) * density) spawnAir(kind);
      const drift = breeze();
      for (let i = air.length - 1; i >= 0; i--) {
        const drop = air[i];
        const prev = drop.y;
        drop.y += drop.speed * dt;
        drop.x += (snow ? Math.sin(clock + drop.phase) * 18 + drift * 0.25 : drift) * dt;
        const onSide = Boolean(edgeAt(drop.x));
        const sky = desktop ? ((layout.top || 0) >= 12 ? layout.top : 0) : 1;
        if (sky > 0 && drop.impact && prev < sky && drop.y >= sky) {
          splash(drop.x, sky, kind);
          addMass(drop.x, gain, limit, x => release(x, kind));
          if (onSide && Math.random() < 0.72) bead(drop.x, sky + 4, kind);
          air.splice(i, 1);
          continue;
        }
        const hit = desktop ? crossed(drop.x, prev, drop.y) : null;
        if (hit) {
          splash(drop.x, hit.y, kind);
          addPile(hit, drop.x, gain, kind);
          const held = hit.role === 'dock' || hit.role === 'floor' || Math.random() < 0.58;
          if (held) {
            air.splice(i, 1);
            continue;
          }
          drop.y = hit.y + 4;
        }
        const side = desktop ? cling(drop.x, drop.y) : null;
        if (!drop.impact && ((onSide && drop.y > sky + 8 && Math.random() < dt * (snow ? 0.08 : 0.15)) || (side && Math.random() < dt * (snow ? 0.35 : 0.7)))) {
          const at = side ? side.x : drop.x;
          splash(at, drop.y, kind);
          const made = bead(at, drop.y, kind);
          if (made && side) {
            made.landY = side.land;
            made.x = side.x;
            made.edge = side.x;
            made.minX = side.x - 8;
            made.maxX = side.x + 8;
          }
          air.splice(i, 1);
          continue;
        }
        if (drop.y > viewH + 8) {
          if (desktop) landDrop(drop.x, viewH - 2, kind, gain);
          air.splice(i, 1);
          continue;
        }
        const dim = desktop && covered(drop.x, drop.y);
        if (dim) ctx.globalAlpha = 0.22;
        if (snow) drawFlake(drop);
        else drawStreak(drop, drift);
        if (dim) ctx.globalAlpha = 1;
      }
      if (!desktop) for (const cell of ledge) cell.mass = Math.max(0, cell.mass - dt * (snow ? 0.012 : 0.02));
      if (!desktop || (layout.top || 0) >= 12) drawLedge(kind);
      stepSplashes(dt);
      stepBeads(dt, kind);
      stepDrips(dt);
    }

    function drawStreak(drop, drift) {
      const x2 = drop.x + drift * 0.012 * drop.len;
      const y2 = drop.y + drop.len;
      const g = ctx.createLinearGradient(drop.x, drop.y, x2, y2);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.35, `rgba(255,255,255,${drop.a})`);
      g.addColorStop(1, `rgba(132,166,182,${drop.a * 0.15})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = drop.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    function drawFlake(drop) {
      ctx.save();
      ctx.translate(drop.x, drop.y);
      ctx.rotate(clock * 0.3 + drop.phase);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, drop.r);
      g.addColorStop(0, `rgba(255,255,255,${drop.a})`);
      g.addColorStop(0.55, `rgba(214,228,236,${drop.a * 0.9})`);
      g.addColorStop(1, 'rgba(150,176,190,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, drop.r, 0, Math.PI * 2);
      ctx.fill();
      if (drop.r > 2.2) {
        ctx.strokeStyle = `rgba(255,255,255,${drop.a})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (let arm = 0; arm < 6; arm++) {
          const angle = arm * Math.PI / 3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(angle) * drop.r, Math.sin(angle) * drop.r);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    function drawLeaf(leaf) {
      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.rot);
      ctx.scale(leaf.s, leaf.s * 0.62);
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.bezierCurveTo(14, -8, 16, 8, 0, 16);
      ctx.bezierCurveTo(-16, 8, -14, -8, 0, -16);
      ctx.fillStyle = leaf.color;
      ctx.fill();
      ctx.strokeStyle = 'rgba(90,42,24,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(0, 12);
      ctx.stroke();
      ctx.restore();
    }

    function spawnLeaf(y) {
      leaves.push({
        x: rand(-30, viewW),
        y,
        rot: rand(0, Math.PI),
        vr: rand(-1.4, 1.4),
        s: rand(0.55, 1.05),
        color: leafColors[Math.floor(Math.random() * leafColors.length)],
        vx: breeze() * 0.4 + rand(-10, 30),
        vy: rand(18, 46) * reduce,
        phase: rand(0, 10),
        mode: 'fall',
        hold: 0
      });
    }

    function stepLeaves(dt) {
      const gust = Math.max(0, Math.sin(clock * 0.6)) > 0.92;
      const room = desktop ? 170 : Math.round(26 * density * reduce);
      const rate = desktop && leaves.length > 110 ? 0.12 : 0.4;
      if (leaves.length < room && Math.random() < rate * density) spawnLeaf(rand(-40, -8));
      for (let i = leaves.length - 1; i >= 0; i--) {
        const leaf = leaves[i];
        if (leaf.mode === 'sweep') {
          leaf.life = (leaf.life || 0) + dt;
          leaf.x += leaf.vx * dt;
          leaf.y += leaf.vy * dt;
          leaf.vy += 50 * dt;
          leaf.rot += dt * 5;
          if (leaf.life > 1.2 || leaf.y > viewH + 24 || leaf.x < -40 || leaf.x > viewW + 40) {
            leaves.splice(i, 1);
            continue;
          }
          drawLeaf(leaf);
          continue;
        }
        if (leaf.mode === 'rest') {
          if (!desktop) {
            leaf.hold -= dt;
            if (leaf.hold <= 0) leaf.mode = edgeAt(leaf.x) ? 'slide' : 'fall';
          }
          leaf.rot += Math.sin(clock + leaf.phase) * 0.004;
        } else if (leaf.mode === 'slide') {
          leaf.vy += 16 * dt;
          leaf.y += leaf.vy * dt;
          const anchor = leaf.anchor != null ? leaf.anchor : (desktop ? (leaf.x > viewW / 2 ? viewW - 16 : 16) : sidebarWidth - 18);
          leaf.x += (anchor - leaf.x) * 0.08;
          leaf.x += Math.sin(leaf.y * 0.04) * 0.3;
          leaf.rot += dt * 1.4;
          if (desktop && leaf.landY && leaf.y >= leaf.landY) settleLeaf(leaf, leaf.landY);
        } else {
          const prev = leaf.y;
          leaf.vy += Math.sin(clock * 2 + leaf.phase) * 8 * dt;
          leaf.vx += Math.sin(clock + leaf.phase) * 12 * dt;
          if (gust) leaf.vx += 80 * dt;
          leaf.x += leaf.vx * dt;
          leaf.y += leaf.vy * dt;
          leaf.rot += leaf.vr * dt;
          const hit = desktop ? crossed(leaf.x, prev, leaf.y) : null;
          if (hit) settleLeaf(leaf, hit.y);
          else if (!desktop && leaf.y > 0 && leaf.y < 18 && Math.random() < dt * 0.8) {
            leaf.mode = 'rest';
            leaf.y = rand(4, 14);
            leaf.hold = rand(1.1, 2.8);
          } else if (desktop) {
            const side = cling(leaf.x, leaf.y);
            if (side && Math.random() < dt * 0.55) {
              leaf.mode = 'slide';
              leaf.anchor = side.x;
              leaf.landY = side.land;
            } else if (edgeAt(leaf.x) && leaf.y > 20 && Math.random() < dt * 0.25) leaf.mode = 'slide';
          } else if (edgeAt(leaf.x) && leaf.y > 20 && Math.random() < dt * 0.25) leaf.mode = 'slide';
        }
        if (leaf.mode !== 'rest' && (leaf.y > viewH + 30 || leaf.x > viewW + 40)) leaves.splice(i, 1);
        else drawLeaf(leaf);
      }
    }

    function settleLeaf(leaf, y) {
      leaf.mode = 'rest';
      leaf.y = y - rand(2, 8);
      leaf.x += rand(-8, 8);
      leaf.hold = 1e9;
      leaf.vy = 0;
      leaf.rot = rand(-0.5, 0.5);
    }

    function stepWind(dt) {
      const gust = 0.65 + Math.pow(Math.max(0, Math.sin(clock * 0.85)), 2) * 1.8;
      const cap = Math.round((desktop ? 70 : 36) * density * reduce);
      if (motes.length < cap && Math.random() < 0.8) {
        motes.push({x: -40, y: rand(0, viewH), len: rand(40, 140), speed: rand(280, 760) * gust * reduce, a: rand(0.12, 0.32), w: rand(0.6, 1.6), dust: Math.random() < 0.3});
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      for (let i = motes.length - 1; i >= 0; i--) {
        const mote = motes[i];
        mote.x += mote.speed * dt;
        const caught = desktop ? (mote.x < edgeBand || mote.x > viewW - edgeBand) : (mote.x > sidebarWidth - 8 && mote.x < sidebarWidth + 8);
        if (mote.dust && caught && Math.random() < 0.4) {
          mote.x = desktop && mote.x > viewW / 2 ? viewW - 8 : (desktop ? 8 : sidebarWidth - 6);
          mote.y += mote.speed * 0.15 * dt;
          mote.speed *= 0.92;
        }
        const g = ctx.createLinearGradient(mote.x, mote.y, mote.x + mote.len, mote.y);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(${mote.dust ? '186,164,120' : '226,232,224'},${mote.a})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = g;
        ctx.lineWidth = mote.w;
        ctx.beginPath();
        ctx.moveTo(mote.x, mote.y);
        ctx.lineTo(mote.x + mote.len, mote.y + Math.sin(mote.x * 0.01) * 3);
        ctx.stroke();
        if (mote.x > viewW + 20 || mote.y > viewH) motes.splice(i, 1);
      }
    }

    function stepHaze(dt) {
      if (motes.length < 5) {
        for (let i = motes.length; i < 5; i++) motes.push({x: rand(0, viewW), y: rand(0, viewH), rx: rand(180, 360), ry: rand(80, 160), a: rand(0.05, 0.1), vx: rand(8, 22)});
      }
      const veil = ctx.createLinearGradient(0, 0, 0, viewH);
      veil.addColorStop(0, 'rgba(214,218,212,0.16)');
      veil.addColorStop(0.5, 'rgba(196,202,196,0.08)');
      veil.addColorStop(1, 'rgba(186,192,186,0.14)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, viewW, viewH);
      for (const band of motes) {
        band.x += band.vx * dt;
        if (band.x - band.rx > viewW) band.x = -band.rx;
        const g = ctx.createRadialGradient(band.x, band.y, 20, band.x, band.y, band.rx);
        g.addColorStop(0, `rgba(228,232,226,${band.a})`);
        g.addColorStop(1, 'rgba(228,232,226,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(band.x, band.y, band.rx, band.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (bokeh.length < 18) bokeh.push({x: rand(0, viewW), y: viewH + 4, r: rand(0.8, 1.8), a: rand(0.15, 0.35), vy: rand(6, 14)});
      for (let i = bokeh.length - 1; i >= 0; i--) {
        const speck = bokeh[i];
        speck.y -= speck.vy * dt;
        ctx.fillStyle = `rgba(120,128,122,${speck.a})`;
        ctx.beginPath();
        ctx.arc(speck.x, speck.y, speck.r, 0, Math.PI * 2);
        ctx.fill();
        if (speck.y < -4) bokeh.splice(i, 1);
      }
    }

    function stepLights() {
      const count = Math.max(8, Math.floor(viewW / 78));
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(232, 206, 150, 0.35)';
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = (i + 0.5) * (viewW / count);
        const y = 16 + Math.sin(i * 0.7) * 5;
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
      for (let i = 0; i < count; i++) {
        const x = (i + 0.5) * (viewW / count);
        const y = 16 + Math.sin(i * 0.7) * 5;
        const glow = 1.6 + Math.sin(clock * 2 + i) * 0.8;
        const colors = ['rgba(243,215,161,', 'rgba(247,241,228,', 'rgba(231,184,176,', 'rgba(213,228,207,'];
        const color = colors[i % colors.length];
        const g = ctx.createRadialGradient(x, y, 0, x, y, glow * 4);
        g.addColorStop(0, color + '0.95)');
        g.addColorStop(1, color + '0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, glow * 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function stepBokeh(dt) {
      if (bokeh.length < 8) bokeh.push({x: rand(0, viewW), y: rand(0, viewH), r: rand(18, 46), a: rand(0.035, 0.07), vx: rand(-8, 8), vy: rand(4, 12), color: Math.random() < 0.5 ? '232,196,140' : '214,164,156'});
      for (const orb of bokeh) {
        orb.x += orb.vx * dt;
        orb.y += orb.vy * dt;
        if (orb.y > viewH + orb.r) orb.y = -orb.r;
        const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
        g.addColorStop(0, `rgba(${orb.color},${orb.a})`);
        g.addColorStop(1, `rgba(${orb.color},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function vary(n) {
      const x = Math.sin(n * 12.9898) * 43758.5453;
      return x - Math.floor(x);
    }

    function sags(pts) {
      const y = pts[0].y;
      const left = pts[0].x;
      const right = pts[pts.length - 1].x;
      if (right - left < 36) return [];
      const found = [];
      for (let x = left + 22; x < right - 16; x += 30) {
        let mass = 0;
        let dist = 26;
        for (const p of pts) {
          const gap = Math.abs(p.x - x);
          if (gap < dist) { dist = gap; mass = p.mass; }
        }
        const roll = vary(x * 0.13 + y * 0.07);
        if (mass < 1.7 || roll < 0.62) continue;
        const grown = Math.log2(1 + mass);
        found.push({
          x: x + (roll - 0.5) * 12,
          len: 10 + roll * grown * 11,
          half: 11 + grown * 2.8 + (1 - roll) * 4
        });
      }
      const kept = [];
      for (const sag of found.sort((a, b) => a.x - b.x)) {
        const prev = kept[kept.length - 1];
        if (prev && sag.x - prev.x < (prev.half + sag.half) * 0.8) continue;
        kept.push(sag);
      }
      return kept;
    }

    function traceBank(pts, y, belly, drips) {
      const first = pts[0];
      const end = pts[pts.length - 1];
      if (end.x - first.x < 34) {
        const cx = (first.x + end.x) / 2;
        const cap = Math.max(first.cap, end.cap);
        const hang = Math.max(belly, cap * 0.42);
        ctx.beginPath();
        ctx.moveTo(cx - cap * 0.85, y + 1);
        ctx.bezierCurveTo(cx - cap * 1.05, y - cap * 0.35, cx - cap * 0.35, y - cap, cx, y - cap);
        ctx.bezierCurveTo(cx + cap * 0.55, y - cap * 0.85, cx + cap * 0.9, y - cap * 0.1, cx + cap * 0.55, y + 2);
        ctx.bezierCurveTo(cx + cap * 0.2, y + hang, cx - cap * 0.35, y + hang * 0.85, cx - cap * 0.85, y + 1);
        ctx.closePath();
        return;
      }
      const lip = Math.max(6, first.cap * 0.45);
      const floor = y + Math.max(2, belly * 0.22);
      ctx.beginPath();
      ctx.moveTo(first.x - lip, floor);
      ctx.quadraticCurveTo(first.x - lip * 1.15, y - first.cap * 0.2, first.x - lip * 0.2, y - first.cap);
      for (let i = 1; i < pts.length; i++) {
        const prev = pts[i - 1];
        const p = pts[i];
        const mid = (prev.x + p.x) / 2;
        ctx.quadraticCurveTo(prev.x, y - prev.cap, mid, y - (prev.cap + p.cap) * 0.5);
      }
      ctx.quadraticCurveTo(end.x, y - end.cap, end.x + lip * 0.35, y - end.cap * 0.15);
      ctx.quadraticCurveTo(end.x + lip, floor + belly * 0.35, end.x, floor);
      const ordered = drips.filter(d => d.x > first.x + 10 && d.x < end.x - 10).sort((a, b) => b.x - a.x);
      let cursor = end.x;
      for (const d of ordered) {
        const mouth = Math.max(7, d.half);
        const right = Math.min(cursor - 3, d.x + mouth);
        const left = d.x - mouth * 0.9;
        if (right - left < 8 || left < first.x) continue;
        const wave = floor + belly * (0.12 + vary(d.x) * 0.18);
        ctx.quadraticCurveTo(cursor, floor + 1, right, wave);
        const radius = Math.max(6, Math.min(mouth * 0.46, d.len * 0.42));
        const bulbY = wave + d.len - radius;
        ctx.bezierCurveTo(right - mouth * 0.04, wave + d.len * 0.28, d.x + radius * 1.25, bulbY - radius * 0.15, d.x + radius * 0.2, bulbY);
        ctx.arc(d.x, bulbY, radius, 0.12, Math.PI - 0.12, false);
        ctx.bezierCurveTo(d.x - radius * 1.2, bulbY - radius * 0.1, left + mouth * 0.08, wave + d.len * 0.34, left, wave);
        cursor = left;
      }
      ctx.quadraticCurveTo((cursor + first.x) / 2, floor + belly * 0.12, first.x - lip * 0.15, floor);
      ctx.closePath();
    }

    function drawBank(pts, snow) {
      const y = pts[0].y;
      const drips = snow ? sags(pts) : [];
      const belly = snow ? 8 : 3;
      const top = Math.min(...pts.map(p => y - p.cap));
      const lowest = drips.reduce((max, drip) => Math.max(max, drip.len), belly);
      const body = ctx.createLinearGradient(0, top - 2, 0, y + lowest + 6);
      if (snow) {
        body.addColorStop(0, 'rgba(255,255,255,0.99)');
        body.addColorStop(0.34, 'rgba(250,253,255,0.98)');
        body.addColorStop(0.68, 'rgba(220,240,248,0.97)');
        body.addColorStop(1, 'rgba(150,198,216,0.96)');
      } else {
        body.addColorStop(0, 'rgba(236,248,252,0.7)');
        body.addColorStop(1, 'rgba(150,198,214,0.4)');
      }
      ctx.save();
      ctx.shadowColor = snow ? 'rgba(24,52,72,0.3)' : 'rgba(70,110,130,0.16)';
      ctx.shadowBlur = snow ? 14 : 6;
      ctx.shadowOffsetY = snow ? 5 : 2;
      traceBank(pts, y, belly, drips);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.restore();
      ctx.save();
      traceBank(pts, y, belly, drips);
      ctx.clip();
      const gloss = ctx.createLinearGradient(0, top, 0, y + 4);
      gloss.addColorStop(0, snow ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.35)');
      gloss.addColorStop(0.58, 'rgba(255,255,255,0.05)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gloss;
      ctx.fillRect(pts[0].x - 30, top - 6, pts[pts.length - 1].x - pts[0].x + 60, (y - top) * 0.7);
      ctx.restore();
    }

    function snowRuns(pts) {
      const groups = [];
      let current = [];
      for (const p of pts) {
        if (current.length && p.x - current[current.length - 1].x > 96) {
          groups.push(current);
          current = [];
        }
        current.push(p);
      }
      if (current.length) groups.push(current);
      return groups;
    }

    function drawGrounds(kind) {
      const snow = kind === 'snow';
      for (const ground of grounds) {
        if (ground.role === 'win-bottom') continue;
        const raw = ground.cells.map(cell => {
          const grown = Math.log2(1 + Math.max(cell.mass, 0));
          const lump = vary(cell.x * 0.11 + ground.y * 0.02);
          const cap = (snow ? 12 : 2.4) + grown * (snow ? 4.2 : 1.2) + (lump - 0.5) * (snow ? 7 : 1.2);
          return {x: cell.x, y: ground.y, cap: Math.max(snow ? 8 : 1.8, cap), mass: cell.mass};
        });
        const pts = [];
        for (let i = 0; i < raw.length; i++) {
          if (raw[i].mass >= 0.2) {
            pts.push(raw[i]);
            continue;
          }
          if (!snow) continue;
          const left = raw.slice(Math.max(0, i - 2), i).some(p => p.mass >= 0.35);
          const right = raw.slice(i + 1, i + 3).some(p => p.mass >= 0.35);
          if (left && right) pts.push({x: raw[i].x, y: raw[i].y, cap: 7 + vary(raw[i].x) * 3, mass: 0.2});
        }
        for (const run of snowRuns(pts)) drawBank(run, snow);
      }
    }

    function toolFor(name) {
      if (name === 'snow') return 'plow';
      if (name === 'christmas') return 'sleigh';
      if (name === 'leaves') return 'broom';
      if (name === 'wind') return 'duster';
      if (name === 'haze') return 'cloth';
      return 'coat';
    }

    function workLead() {
      if (!janitor) return 0;
      if (janitor.tool === 'plow') return 42;
      if (janitor.tool === 'sleigh') return 24;
      if (janitor.tool === 'broom') return 18;
      return 0;
    }

    function dirtySpots() {
      const spots = [];
      for (const ground of grounds) {
        if (ground.role === 'win-bottom') continue;
        const dirty = ground.cells.some(cell => cell.mass > 0.2);
        if (!dirty && ground.role !== 'dock' && ground.role !== 'floor') continue;
        const step = Math.max(64, Math.min(130, ground.w / 6));
        for (let x = ground.x + 24; x < ground.x + ground.w - 12; x += step) spots.push({x, y: ground.y});
      }
      for (const leaf of leaves) if (leaf.mode === 'rest') spots.push({x: leaf.x, y: leaf.y + 8});
      if (!spots.length) {
        const y = layout.dock && layout.dock.side === 'bottom' ? layout.dock.y + 4 : Math.max(40, viewH - 30);
        for (let x = 50; x < viewW; x += 150) spots.push({x, y});
      }
      spots.sort((a, b) => a.y - b.y || a.x - b.x);
      return spots.slice(0, 42);
    }

    function nearbyMass(x, y) {
      let total = 0;
      for (const ground of grounds) {
        if (Math.abs(ground.y - y) > 30) continue;
        for (const cell of ground.cells) if (Math.abs(cell.x - x) < 38) total += cell.mass;
      }
      return total;
    }

    function cleanNear(dt) {
      const x = janitor.x + workLead();
      const y = janitor.foot;
      const reach = janitor.tool === 'plow' || janitor.tool === 'sleigh' ? 58 : 42;
      const rate = janitor.tool === 'plow' || janitor.tool === 'sleigh' ? 4.4 : 3.2;
      const ahead = janitor.tool === 'plow' || janitor.tool === 'sleigh';
      for (const ground of grounds) {
        for (const cell of ground.cells) {
          if (cell.mass <= 0 || Math.hypot(cell.x - x, ground.y - y) > reach) continue;
          const take = Math.min(cell.mass, dt * rate);
          cell.mass -= take;
          if (take > 0.04 && bits.length < 48 && Math.random() < 0.5) {
            bits.push({x: cell.x, y: ground.y, vx: ahead ? rand(28, 86) : (x < cell.x ? 36 : -36) + rand(-16, 16), vy: rand(-70, -12), life: 0, kind: janitor.tool, spark: janitor.tool === 'sleigh' && Math.random() < 0.5});
          }
        }
      }
      const sky = layout.top || 0;
      for (const cell of ledge) {
        if (cell.mass > 0 && Math.hypot(cell.x - x, sky - y) < 42) cell.mass = Math.max(0, cell.mass - dt * rate);
      }
      if (janitor.tool === 'broom') {
        for (const leaf of leaves) {
          if (leaf.mode !== 'rest' || Math.hypot(leaf.x - x, leaf.y - y) > 52) continue;
          leaf.mode = 'sweep';
          leaf.vx = x <= leaf.x ? rand(80, 150) : rand(-150, -80);
          leaf.vy = rand(-46, -8);
          leaf.life = 0;
        }
      }
      if (janitor.tool === 'duster') {
        for (let i = motes.length - 1; i >= 0; i--) if (Math.hypot(motes[i].x - x, motes[i].y - y) < 72) motes.splice(i, 1);
      }
      if (janitor.tool === 'cloth') {
        for (const band of motes) if (Math.hypot(band.x - x, band.y - y) < 130) band.a *= Math.max(0, 1 - dt * 0.85);
      }
    }

    function stepBits(dt) {
      for (let i = bits.length - 1; i >= 0; i--) {
        const bit = bits[i];
        bit.life += dt;
        bit.x += bit.vx * dt;
        bit.y += bit.vy * dt;
        bit.vy += 90 * dt;
        const fade = Math.max(0, 1 - bit.life / 0.7);
        if (fade <= 0) { bits.splice(i, 1); continue; }
        ctx.globalAlpha = fade;
        ctx.beginPath();
        if (bit.kind === 'broom') {
          ctx.fillStyle = '#c4533a';
          ctx.fillRect(bit.x, bit.y, 5, 2.4);
        } else if (bit.kind === 'plow' || (bit.kind === 'sleigh' && !bit.spark)) {
          ctx.fillStyle = '#fff';
          ctx.arc(bit.x, bit.y, 2.4, 0, Math.PI * 2);
          ctx.fill();
        } else if (bit.spark) {
          ctx.fillStyle = '#e6c36a';
          ctx.fillRect(bit.x, bit.y, 2.2, 2.2);
        } else {
          ctx.fillStyle = 'rgba(186,214,224,0.95)';
          ctx.arc(bit.x, bit.y, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    function paintShadow(width) {
      ctx.fillStyle = 'rgba(36,48,42,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2, width, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    function paintEyes(x, y) {
      ctx.fillStyle = 'rgba(232,140,120,0.45)';
      ctx.beginPath();
      ctx.arc(x - 2.5, y + 1.7, 1.15, 0, Math.PI * 2);
      ctx.arc(x + 2.6, y + 1.7, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#24302c';
      ctx.beginPath();
      ctx.ellipse(x - 1.7, y, 0.72, 0.95, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 1.8, y, 0.72, 0.95, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x - 1.45, y - 0.35, 0.28, 0, Math.PI * 2);
      ctx.arc(x + 2.05, y - 0.35, 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9846a';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(x, y + 2.5, 1.55, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }

    function paintBox(x, y, w, h, r, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    }

    function drawCoat(step) {
      paintShadow(14);
      paintBox(-8, -8 + step, 8, 8, 2, '#e2b23a');
      paintBox(-8, -3 + step, 8, 3, 1, '#c9842a');
      paintBox(2, -10 - step, 9, 10, 2, '#f0c44e');
      paintBox(2, -4 - step, 9, 3, 1, '#d3922a');
      ctx.fillStyle = '#f2c14d';
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.quadraticCurveTo(-12, -28, -6, -36);
      ctx.lineTo(8, -36);
      ctx.quadraticCurveTo(13, -28, 11, -12);
      ctx.quadraticCurveTo(1, -8, -10, -14);
      ctx.fill();
      ctx.fillStyle = '#e3a62e';
      ctx.beginPath();
      ctx.arc(1, -40, 8.2, Math.PI, 0);
      ctx.quadraticCurveTo(11, -33, 8, -29);
      ctx.lineTo(-6, -29);
      ctx.quadraticCurveTo(-9, -33, -7, -40);
      ctx.fill();
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(1, -35, 5.2, 0, Math.PI * 2);
      ctx.fill();
      paintEyes(1, -35.4);
      ctx.strokeStyle = 'rgba(176,112,28,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(1, -29);
      ctx.lineTo(0, -14);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath();
      ctx.moveTo(-5, -33);
      ctx.lineTo(-2, -33);
      ctx.lineTo(-3, -15);
      ctx.lineTo(-6, -15);
      ctx.fill();
      ctx.fillStyle = '#3e4a40';
      ctx.beginPath();
      ctx.ellipse(-4, -2, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.ellipse(6, -2, 4.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f4d2b2';
      ctx.strokeStyle = '#e07a2f';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (step > 1.2) {
        ctx.moveTo(4, -28);
        ctx.quadraticCurveTo(16, -46, 10 + step * 4, -54);
      } else {
        ctx.moveTo(5, -28);
        ctx.quadraticCurveTo(12, -24, 14, -16 + step);
      }
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(step > 1.2 ? 10 + step * 4 : 14, step > 1.2 ? -54 : -16 + step, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawSweeper(step) {
      paintShadow(16);
      ctx.strokeStyle = '#3e4a40';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3, -16);
      ctx.lineTo(-5 + step * 3, -1);
      ctx.moveTo(3, -16);
      ctx.lineTo(5 - step * 3, -1);
      ctx.stroke();
      paintBox(-10 + step * 2, -4, 8, 4, 2, '#5c4634');
      paintBox(1 - step * 2, -4, 8, 4, 2, '#6b5340');
      paintBox(-8, -32, 16, 18, 4, '#f6f1e7');
      paintBox(-8, -30, 16, 11, 3, '#6e8f78');
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(0, -38, 5.5, 0, Math.PI * 2);
      ctx.fill();
      paintEyes(0, -38.2);
      ctx.fillStyle = '#6e8f78';
      ctx.beginPath();
      ctx.ellipse(1, -42, 7, 2.6, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(-1, -44.2, 9, 2.4);
      ctx.strokeStyle = '#8a5a32';
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const hx = 18 + step * 5;
      const hy = -4 + step;
      ctx.moveTo(3, -24);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.strokeStyle = '#e2b15a';
      ctx.lineWidth = 1.5;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(hx + 7, hy + 7 + i * 0.55);
        ctx.stroke();
      }
    }

    function drawWheel(x, y, spin) {
      ctx.fillStyle = '#2c3330';
      ctx.beginPath();
      ctx.arc(x, y, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d7dee2';
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#9aa7ae';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const angle = spin + i * Math.PI / 3;
        ctx.moveTo(x + Math.cos(angle) * 2.4, y + Math.sin(angle) * 2.4);
        ctx.lineTo(x + Math.cos(angle) * 6, y + Math.sin(angle) * 6);
      }
      ctx.stroke();
    }

    function drawPlow(person, step) {
      paintShadow(36);
      drawWheel(-12, -7, person.phase);
      drawWheel(18, -7, person.phase + 0.4);
      paintBox(-24, -28, 50, 20, 5, '#e07a2f');
      paintBox(-24, -18, 50, 6, 2, '#c4621e');
      ctx.fillStyle = '#e7eef2';
      ctx.beginPath();
      ctx.moveTo(24, -20);
      ctx.lineTo(52, -7);
      ctx.lineTo(47, -2);
      ctx.lineTo(20, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#b7c4cc';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      paintBox(-2, -42, 20, 16, 3, '#d7eef6');
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(8, -33, 4.4, 0, Math.PI * 2);
      ctx.fill();
      paintEyes(8, -33.2);
      ctx.fillStyle = '#3f5c4c';
      ctx.beginPath();
      ctx.arc(8, -36.5, 4.6, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(12, -39, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7e7a2';
      ctx.beginPath();
      ctx.arc(26, -16, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(50 + i * 4, -8 - i * 5 + step * 2, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawSleigh(person, step) {
      paintShadow(42);
      ctx.strokeStyle = '#e6c36a';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-40, -2);
      ctx.quadraticCurveTo(-34, -9, -10, -6);
      ctx.lineTo(10, -6);
      ctx.stroke();
      ctx.fillStyle = '#c4453a';
      ctx.beginPath();
      ctx.moveTo(-38, -10);
      ctx.quadraticCurveTo(-40, -30, -18, -30);
      ctx.lineTo(8, -28);
      ctx.quadraticCurveTo(14, -26, 12, -10);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e6c36a';
      ctx.fillRect(-32, -15, 40, 2.2);
      paintBox(-30, -26, 9, 8, 1.5, '#2f6b4f');
      paintBox(-21, -29, 8, 8, 1.5, '#f7f1e6');
      paintBox(-16, -24, 7, 7, 1.5, '#e6c36a');
      ctx.strokeStyle = '#c4453a';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-17, -29);
      ctx.lineTo(-17, -21);
      ctx.moveTo(-21, -25);
      ctx.lineTo(-13, -25);
      ctx.stroke();
      paintBox(-6, -42, 16, 16, 4, '#d64545');
      ctx.fillStyle = '#f7f7f7';
      ctx.fillRect(-6, -30, 16, 4);
      ctx.fillStyle = '#2c3330';
      ctx.fillRect(-1, -36, 8, 2.4);
      ctx.fillStyle = '#e6c36a';
      ctx.fillRect(1.4, -36.6, 3.2, 3.4);
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(2, -46, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f7f7f7';
      ctx.beginPath();
      ctx.ellipse(2, -42, 5.4, 4.4, 0, 0, Math.PI);
      ctx.fill();
      paintEyes(2, -47);
      ctx.fillStyle = '#d64545';
      ctx.beginPath();
      ctx.moveTo(-5, -49);
      ctx.lineTo(3, -62);
      ctx.lineTo(9, -48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#f7f7f7';
      ctx.fillRect(-6, -50, 16, 3);
      ctx.beginPath();
      ctx.arc(3, -62, 2.3, 0, Math.PI * 2);
      ctx.fill();
      const lift = step * 3;
      ctx.strokeStyle = '#6b4428';
      ctx.lineWidth = 2.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, -14);
      ctx.lineTo(15, -1 + lift);
      ctx.moveTo(24, -14);
      ctx.lineTo(26, -1 - lift);
      ctx.moveTo(30, -16);
      ctx.lineTo(28, -1 - lift);
      ctx.moveTo(36, -16);
      ctx.lineTo(39, -1 + lift);
      ctx.stroke();
      ctx.fillStyle = '#a56b3c';
      ctx.beginPath();
      ctx.ellipse(28, -21, 15, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(36, -25, 4.6, 6.2, -0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(42, -29, 7.4, 4.6, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(39, -33, 2.1, 3.1, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e24b4b';
      ctx.beginPath();
      ctx.arc(49, -29, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b4428';
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(40, -33);
      ctx.lineTo(35, -44);
      ctx.moveTo(37, -39);
      ctx.lineTo(30, -41);
      ctx.moveTo(36.5, -41);
      ctx.lineTo(33, -46);
      ctx.stroke();
      ctx.strokeStyle = '#e6c36a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(12, -18);
      ctx.lineTo(20, -20);
      ctx.stroke();
      ctx.fillStyle = '#2a3330';
      ctx.beginPath();
      ctx.arc(44, -30, 0.75, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawWalker(step, kind) {
      paintShadow(13);
      ctx.strokeStyle = '#3e4a40';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3, -15);
      ctx.lineTo(-4 + step * 3, 0);
      ctx.moveTo(3, -15);
      ctx.lineTo(4 - step * 3, 0);
      ctx.stroke();
      paintBox(-7, -30, 14, 16, 4, kind === 'duster' ? '#6e8f78' : '#d7e2dc');
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(0, -36, 5.2, 0, Math.PI * 2);
      ctx.fill();
      paintEyes(0, -36);
      ctx.fillStyle = '#3f5c4c';
      ctx.fillRect(-6, -42, 12, 3);
      if (kind === 'duster') {
        ctx.strokeStyle = '#e07a2f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, -34);
        ctx.quadraticCurveTo(6, -30, 12, -22);
        ctx.stroke();
        ctx.strokeStyle = '#8a5a32';
        ctx.beginPath();
        ctx.moveTo(2, -24);
        ctx.lineTo(16, -12);
        ctx.stroke();
        ctx.fillStyle = '#e8c48c';
        ctx.beginPath();
        ctx.arc(18, -10, 5, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.fillStyle = '#f7f7f7';
      ctx.save();
      ctx.translate(10, -22 + step * 2);
      ctx.rotate(-0.4);
      ctx.fillRect(0, 0, 11, 7);
      ctx.restore();
    }

    function drawHello(amount) {
      ctx.strokeStyle = '#f4d2b2';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8, -30);
      ctx.quadraticCurveTo(-18, -46, -14 - amount * 8, -58);
      ctx.stroke();
      ctx.fillStyle = '#f4d2b2';
      ctx.beginPath();
      ctx.arc(-14 - amount * 8, -60, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawJanitor(person) {
      const step = person.greet > 0 ? 1.4 + Math.sin((1.15 - person.greet) * 18) * 0.35 : Math.sin(person.phase);
      const hop = person.greet > 0 ? Math.abs(Math.sin(person.greet * 9)) * 8 : 0;
      ctx.save();
      ctx.translate(person.x, person.foot - hop);
      ctx.scale(1.6, 1.6);
      if (person.tool === 'plow') drawPlow(person, step);
      else if (person.tool === 'sleigh') drawSleigh(person, step);
      else if (person.tool === 'broom') drawSweeper(step);
      else if (person.tool === 'duster' || person.tool === 'cloth') drawWalker(step, person.tool);
      else drawCoat(step);
      if (person.greet > 0 && person.tool !== 'plow' && person.tool !== 'sleigh') drawHello(Math.max(0, step - 1));
      ctx.restore();
    }

    function stepJanitor(dt) {
      if (!janitor) return;
      const spot = janitor.spots[janitor.index];
      const lead = workLead();
      const vehicle = janitor.tool === 'plow' || janitor.tool === 'sleigh';
      const speed = nearbyMass(janitor.x + lead, janitor.foot) > 0.65 ? (vehicle ? 46 : 36) : (vehicle ? 124 : 142);
      janitor.phase += dt * (vehicle ? 8 : speed > 80 ? 9 : 5.5);
      if (janitor.greet > 0) janitor.greet = Math.max(0, janitor.greet - dt);
      if (!spot) {
        janitor.x += (vehicle ? 150 : 170) * dt;
        if (janitor.x > viewW + (vehicle ? 120 : 70)) janitor = null;
      } else {
        const dx = spot.x - lead - janitor.x;
        const dy = spot.y - janitor.foot;
        const dist = Math.hypot(dx, dy) || 1;
        janitor.x += (dx / dist) * speed * dt;
        janitor.foot += (dy / dist) * speed * dt;
        if (dist < 24) {
          const mess = nearbyMass(janitor.x + lead, janitor.foot);
          const leavesHere = janitor.tool === 'broom' && leaves.some(leaf => leaf.mode === 'rest' && Math.hypot(leaf.x - janitor.x - lead, leaf.y - janitor.foot) < 44);
          if (mess <= 0.35 && !leavesHere) janitor.index += 1;
        }
      }
      if (!janitor) return;
      cleanNear(dt);
      stepBits(dt);
      drawJanitor(janitor);
    }

    function frame(now) {
      raf = 0;
      const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016);
      last = now;
      clock += dt;
      measure();
      ctx.clearRect(0, 0, viewW, viewH);
      if (scene === 'rain') {
        drawWash('rgba(176,200,210,0.16)', 78);
        ctx.fillStyle = 'rgba(166,196,206,0.45)';
        if (desktop) { ctx.fillRect(0, 0, 1, viewH); ctx.fillRect(viewW - 1, 0, 1, viewH); }
        else ctx.fillRect(sidebarWidth - 1, 0, 1, viewH);
        stepPrecip(dt, 'rain');
        if (desktop) { drawGrounds('rain'); stepEaves(dt, 'rain'); drawSpouts('rain'); stepFalls(dt); }
      } else if (scene === 'snow' || scene === 'christmas') {
        drawWash(scene === 'christmas' ? 'rgba(232,214,190,0.14)' : 'rgba(226,236,242,0.2)', 70);
        stepPrecip(dt, 'snow');
        if (desktop) { drawGrounds('snow'); stepEaves(dt, 'snow'); drawSpouts('snow'); stepFalls(dt); }
        if (scene === 'christmas') { stepLights(); stepBokeh(dt); }
      } else if (scene === 'leaves') stepLeaves(dt);
      else if (scene === 'wind') stepWind(dt);
      else if (scene === 'haze') stepHaze(dt);
      if (desktop && janitor) stepJanitor(dt);
      else if (desktop && bits.length) stepBits(dt);
      if (running && scene !== 'off') raf = requestAnimationFrame(frame);
    }

    function setRunning(on) {
      running = Boolean(on);
      if (!running) stop();
      else if (scene !== 'off') start();
    }

    function setScene(name, opts) {
      if (opts) {
        if (Number.isFinite(Number(opts.wind))) wind = Number(opts.wind);
        if (Number.isFinite(Number(opts.density))) density = Math.min(1.6, Math.max(0.4, Number(opts.density)));
      }
      const allowed = ['rain', 'snow', 'leaves', 'christmas', 'wind', 'haze'];
      const next = allowed.includes(name) ? name : 'off';
      if (next === scene) return;
      scene = next;
      reset();
      measure();
      if (scene === 'rain') {
        seedRain('rain', Math.round((desktop ? 110 : 70) * density));
        const left = () => rand(8, Math.max(12, (desktop ? edgeBand : sidebarWidth) - 6));
        for (let i = 0; i < (desktop ? 10 : 6); i++) bead(left(), rand(12, viewH * 0.75), 'rain');
        if (desktop) for (let i = 0; i < 10; i++) bead(viewW - rand(8, edgeBand - 6), rand(12, viewH * 0.75), 'rain');
        for (let i = 0; i < 4; i++) drip(rand((desktop ? edgeBand : sidebarWidth) + 24, Math.max((desktop ? edgeBand : sidebarWidth) + 40, viewW - 20)), 'rain');
      }
      if (scene === 'snow' || scene === 'christmas') {
        seedRain('snow', Math.round((scene === 'christmas' ? 48 : 70) * density));
        for (let i = 0; i < (desktop ? 8 : 5); i++) bead(rand(8, Math.max(12, (desktop ? edgeBand : sidebarWidth) - 6)), rand(12, viewH * 0.7), 'snow');
        if (desktop) for (let i = 0; i < 8; i++) bead(viewW - rand(8, edgeBand - 6), rand(12, viewH * 0.7), 'snow');
      }
      if (scene === 'leaves') for (let i = 0; i < 12; i++) spawnLeaf(rand(0, viewH));
      if (scene === 'off' || !running) { stop(); clear(); return; }
      start();
    }

    function setSurfaces(value) {
      const next = value && typeof value === 'object' ? value : {};
      layout = {
        windows: Array.isArray(next.windows) ? next.windows.filter(win => win && win.w > 40 && win.h > 40) : [],
        dock: next.dock && next.dock.w > 0 ? next.dock : null,
        top: Number(next.top) || 0
      };
      surfacesDirty = true;
    }

    function summon() {
      if (!desktop || scene === 'off') return false;
      const spots = dirtySpots();
      const tool = toolFor(scene);
      janitor = {tool, spots, index: 0, x: tool === 'plow' || tool === 'sleigh' ? -110 : -60, foot: spots[0] ? spots[0].y : viewH - 28, phase: 0, greet: 0};
      if (options && typeof options.onArrive === 'function') options.onArrive();
      if (!raf) start();
      return true;
    }

    function hot(x, y) {
      if (!janitor) return false;
      const wide = janitor.tool === 'plow' || janitor.tool === 'sleigh';
      const left = janitor.x - (wide ? 70 : 36) * 1.6;
      const right = janitor.x + (wide ? 90 : 42) * 1.6;
      const top = janitor.foot - 86 * 1.6;
      return x >= left && x <= right && y >= top && y <= janitor.foot + 16;
    }

    function greet() {
      if (!janitor) return false;
      janitor.greet = 1.15;
      if (options && typeof options.onGreet === 'function') options.onGreet();
      if (!raf) start();
      return true;
    }

    function stats() {
      let mass = 0;
      for (const cell of ledge) mass += cell.mass;
      for (const ground of grounds) for (const cell of ground.cells) mass += cell.mass;
      return {
        mass: Math.round(mass * 10) / 10,
        grounds: grounds.length,
        windows: layout.windows.length,
        dock: layout.dock ? layout.dock.side : '',
        rested: leaves.filter(leaf => leaf.mode === 'rest').length,
        janitor: janitor ? janitor.tool : '',
        x: janitor ? Math.round(janitor.x) : null,
        y: janitor ? Math.round(janitor.foot) : null
      };
    }

    window.addEventListener('resize', measure);
    const aside = desktop ? null : document.querySelector('aside');
    if (window.ResizeObserver && aside) new ResizeObserver(measure).observe(aside);
    measure();
    return {setScene, setRunning, setSurfaces, summon, greet, hot, stats};
  }

  window.QuietEffects = {mount};
})();
