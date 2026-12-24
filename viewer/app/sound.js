(() => {
// One mono PCM atlas of real engines (SOUNDS.md), fetched when sound is first turned on.
// Keep the original sample boundaries even on 48 kHz devices.
let samples, loading;
V.loadSound = () => loading ||= fetch('motors.wav').then(async response => {
  if (!response.ok) throw Error('Cannot load motors.wav: ' + response.status);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== 44 + 2 * 637440) throw Error('Unexpected motor sample length');
  samples = new Int16Array(bytes, 44);
}).catch(error => { loading = null; console.error(error); });

const clamp = x => Math.max(0, Math.min(1, x));
const ratios = [[108, 151, 191, 226, 261, 296, 337], [99, 139, 179, 218, 257, 303]];
V.makeSound = (ctx, voicesMax) => {
  function gain(out, level = 0) {
    const node = ctx.createGain();
    node.gain.value = level;
    node.connect(out);
    return node;
  }
  const master = gain(ctx.destination);
  const bus = gain(master, 1);
  // A pair of quiet, dark reflections from the opposite bank and the trees.
  for (const side of [-1, 1]) {
    const delay = ctx.createDelay(.2), wall = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    delay.delayTime.value = side < 0 ? .082 : .137;
    wall.frequency.value = 1400;
    pan.pan.value = side * .76;
    bus.connect(delay).connect(wall).connect(pan).connect(gain(master, .14));
  }

  const buffers = [], cars = [], slots = [];
  let now, lastTime, lastFrame;
  function steer(param, to, seconds = .035) {
    param.setTargetAtTime(to, now, seconds);
  }
  function layer(index, out, offset) {
    const source = ctx.createBufferSource(), level = gain(out);
    source.buffer = buffers[index];
    source.loop = true;
    source.connect(level);
    source.start(now, offset);
    return { source, volume: level.gain, rate: source.playbackRate };
  }
  function init() {
    let start = 0;
    for (const size of [72000,67200,52800,144000,144000,47040,48000,62400]) {
      const buf = ctx.createBuffer(1, size, 24000);
      const data = buf.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = samples[start++] / 32768;
      buffers.push(buf);
    }
    for (let i = 0; i < voicesMax; i++) {
      const pan = ctx.createStereoPanner(), filter = ctx.createBiquadFilter();
      filter.Q.value = -.5;
      filter.connect(pan).connect(bus);
      const input = gain(filter);
      slots.push({ pan: pan.pan, tone: filter.frequency, input, layers: [],
        rush: layer(3, input, i * .79), road: layer(4, input, i * .91) });
    }
  }

  function locate(p, cam, o, elapsed, jump) {
    const id = p.id, hyper = p.c.class === 'hypercar';
    const car = cars[id] ||= { id, hyper, gear: 0, shift: -1, hit: -1,
      pitch: (hyper ? [1.32,1.56,1.43] : [1.23,1.06,1.16,1.11])[id % (hyper ? 3 : 4)] };
    const x = p.x - cam.position.x, z = -p.y - cam.position.z;
    const d = Math.max(1, Math.hypot(x, z, p.h - cam.position.y));
    const riding = o.kind === 'follow' || o.kind === 'chase';
    const focus = riding && id === o.id;
    const m = cam.matrixWorld.elements;
    car.pan = focus ? 0 : .82 * (x*m[0] + z*m[2]) / d;
    const speed = p.v * 3.6;
    const gears = ratios[hyper ? 0 : 1];
    let g = jump ? 0 : car.gear;
    while (g < gears.length-1 && speed > gears[g]) g++;
    while (g && speed < gears[g-1] * .86) g--;
    if (jump || !car.distance) {
      car.shift = car.hit = -1;
      car.radial = 0;
    } else {
      if (g !== car.gear) {
        car.up = g > car.gear;
        car.shift = now;
      }
      const radial = (d - car.distance) / elapsed;
      car.radial += (Math.max(-92, Math.min(92, radial)) - car.radial) * (1-Math.exp(-elapsed/.055));
    }
    car.gear = g;
    car.distance = d;
    car.focus = focus;
    car.rev = Math.min(1.015, Math.max(.29 + .015*Math.sin(now*6+id), speed / gears[g]));
    car.doppler = focus ? 1 : 343 / (343 + car.radial);
    const rear = (x*p.tx - z*p.ty) / d;
    car.level = (focus ? 1 : riding ? .48 : 1) * (1 + .14*rear) /
      Math.pow(1 + (d / (o.kind === 'heli' ? 45 : 19))**2, .61);
    car.rank = car.level * (car.slot ? 1.18 : 1);
    return car;
  }

  function play(slot, car, rain) {
    const p = V.pose[car.id], { rev, focus, distance } = car;
    const age = now - car.shift;
    const cut = car.up && age < .09;
    const blip = !car.up && age < .14;
    const load = cut ? 0 : blip || p.c.pedal === 'power' ? 1 : p.brake ? .04 : .27;
    const high = clamp((rev - .7) / .24);
    const rate = car.pitch * rev * car.doppler * (blip ? 1.06 : 1);
    const brightness = (car.hyper ? 6100 : 4600) + (car.id % 3)*750;
    steer(slot.tone, 480 + brightness * (.47 + .53*load) / (1 + distance/115));
    steer(slot.pan, car.pan, .025);
    steer(slot.input.gain, car.level, .029);
    // The three takes share a firing frequency and run continuously through lifts.
    const levels = [(1-high)*load, high*load, (1-load)*(cut ? .18 : .58)];
    for (let i = 0; i < 3; i++) {
      const voice = slot.layers[i];
      steer(voice.rate, rate, age < .14 ? .025 : .049);
      steer(voice.volume, levels[i] * (.45 + .62*rev), cut || blip ? .012 : .052);
    }
    const speed = clamp(p.v/82);
    const slip = clamp(p.spin + p.smoke + .4*p.wide);
    const hit = Math.exp((car.hit-now)/.085);
    steer(slot.road.volume, (.12 + (focus ? .36 : .18)*speed)*speed + .85*hit + (cut ? .24 : 0), .024);
    steer(slot.road.rate, .69 + .51*speed);
    steer(slot.rush.volume, (.085 + .21*rain + .055*p.brake)*speed + .34*slip + .4*hit, .04);
    steer(slot.rush.rate, (.59 + .32*speed - .26*slip)*car.doppler);
  }

  function frame(s, cam, o, dt) {
    now = ctx.currentTime;
    if (!samples || !o.playing || o.playback >= 5 || o.far) {
      steer(master.gain, 0, .033);
      lastTime = undefined;
      return;
    }
    if (!buffers.length) init();
    const elapsed = Math.max(.001, s.time - lastTime);
    const jump = o.cut || lastTime === undefined || Math.abs(elapsed - dt*o.playback) > .35 ||
      s.time < lastTime || now - lastFrame > .4;
    const near = [];
    for (const p of V.pose) {
      if (p.show && p.c.status !== 'out') near.push(locate(p, cam, o, elapsed, jump));
    }
    if (!jump) {
      for (let i = s.events.length-1; i >= 0 && s.events[i].time > lastTime; i--) {
        const e = s.events[i];
        if (e.type === 'contact' || e.type === 'crash') {
          for (const id of [e.car, e.other]) if (cars[id]) cars[id].hit = now;
        }
      }
    }
    lastTime = s.time;
    lastFrame = now;
    near.sort((a,b) => b.rank - a.rank);
    near.length = Math.min(near.length, slots.length);
    // Fade before recycling a slot so a hard camera cut cannot splice two engines.
    for (const slot of slots) {
      if (!slot.car || near.includes(slot.car)) continue;
      if (!slot.release) {
        steer(slot.input.gain, 0, .009);
        slot.release = now + .055;
      }
      if (now < slot.release) continue;
      for (const l of slot.layers) { l.source.stop(); l.source.disconnect(); }
      slot.car.slot = slot.car = null;
    }
    let energy = 0;
    for (const car of near) {
      energy += car.level**2;
      if (!car.slot) {
        const free = slots.find(slot => !slot.car);
        if (!free) continue;
        free.car = car;
        car.slot = free;
        free.layers = [0,1,2].map(i => layer((car.hyper ? 5 : 0)+i, free.input, car.id*.113));
        for (const l of free.layers) l.rate.value = car.pitch * car.rev * car.doppler;
      }
      car.slot.release = 0;
      play(car.slot, car, clamp(o.rain/6));
    }
    steer(master.gain, .94 / Math.sqrt(Math.max(1, energy)), .045);
  }
  return { frame, master };
};

/* ---------- on and off ---------- */
let ctx = null, snd = null, want = false, quiet = 0; try { want = localStorage.getItem('pitwall-sound') === '1'; } catch { }
const start = () => { V.loadSound(); if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; ctx = new A({ latencyHint: 'balanced' }); snd = V.makeSound(ctx, innerWidth < 761 ? 4 : 6); } ctx.resume(); };
const show = () => { const b = document.querySelector('#sound'); b.setAttribute('aria-pressed', want); b.title = (want ? 'Turn sound off' : 'Turn sound on') + '. Plays at 1x and 2x. Key M'; };
V.toggleSound = () => { want = !want; try { localStorage.setItem('pitwall-sound', want ? '1' : '0'); } catch { } if (want) start(); show(); };
document.querySelector('#sound').onclick = V.toggleSound; show();
// a browser lets a page make sound only after a touch or a key, so a choice from last time waits for one
const first = e => { removeEventListener('pointerdown', first, true); removeEventListener('keydown', first, true); if (want && !e.target.closest?.('#sound') && e.key !== 'm') start(); }; addEventListener('pointerdown', first, true); addEventListener('keydown', first, true);
V.hear = (s, cam, o, dt) => { if (snd && want && !document.hidden) { quiet = 0; if (ctx.state === 'suspended') ctx.resume(); snd.frame(s, cam, o, dt); } };
// paused, hidden or switched off: fade out, then let the sound hardware sleep
setInterval(() => { if (!ctx || ctx.state !== 'running' || want && PitFeed.playing && !document.hidden) return; snd.master.gain.setTargetAtTime(0, ctx.currentTime, .05); if (++quiet > 2) { ctx.suspend(); quiet = 0; } }, 150);
})();
