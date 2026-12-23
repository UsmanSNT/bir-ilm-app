import { Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Vector2, Vector3, WebGLRenderer } from "../vendor/three.js";
import { createEnvelope } from "./envelope.js";
import { makePenTrack, writeByHand } from "./handwriting.js";
import { LETTER, LETTER_ROWS, createLetter } from "./letter.js";
import { Orbit } from "./orbit.js";
import { PICTURE_HEIGHT, createParticles, pictureCloud, roseCloud } from "./particles.js";
import { createPen } from "./pen.js";
import { heartGeometry, waxMaterial } from "./seal.js";
import { createStage } from "./stage.js";
import { paperColor, paperGrain } from "./textures.js";
import { clamp, damp, ease, lerp, smooth } from "./util.js";

const FONT = '"Kanvert Qo\'lyozma"';
const INK = "#121a4a";
const PRIVATE = "/kanvert/shaxsiy/";
const FOV = 32;
const HEART_SPOT = { u: 0.5, v: 0.885 };

const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Fayl topilmasa `null`. */
const loadImage = async (name) => {
  const image = new Image();
  image.src = PRIVATE + name;
  try {
    await image.decode();
    return image.naturalWidth ? image : null;
  } catch {
    return null;
  }
};

const LINES = {
  greeting: { size: 146, gap: 0 },
  date: { size: 122, gap: 40 },
  body: { size: 102, gap: 26 },
  note: { size: 102, gap: 90 },
  verse: { size: 102, gap: 40, whole: true },
  sign: { size: 122, gap: 34, align: "right" },
};

/** Xat matni HTML dan olinadi: har `<section>` — bir varaq. */
const readPages = () =>
  [...$("letter").querySelectorAll("section")].map((section) =>
    [...section.querySelectorAll("[data-line]")].map((node) => ({
      text: node.textContent.trim().replace(/\s+/g, " "),
      ...(LINES[node.dataset.line] ?? LINES.body),
    })));

const start = async () => {
  await Promise.all([document.fonts.load(`80px ${FONT}`, "Sevgilim o‘"), window.letterReady]);
  const renderer = new WebGLRenderer({ canvas: $("scene"), antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  let ratio = Math.min(devicePixelRatio || 1, 2);
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 60);

  const { scene, backdrop, setNight } = createStage(renderer);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const grain = paperGrain(anisotropy);
  const envelope = createEnvelope({ name: $("letter").dataset.to, font: FONT, ink: INK, grain, anisotropy });
  scene.add(envelope.group);

  const paper = paperColor(1024, 1611, "#fbf5ec", 9, anisotropy);
  const leaves = readPages().map((blocks, i, all) => {
    const last = i === all.length - 1; // oxirgi varaqda yurakchaga joy qoladi
    const leaf = createLetter({ grain, paper, anisotropy, ink: INK });
    const writing = writeByHand({
      width: LETTER.pixels, height: LETTER_ROWS, font: FONT, blocks,
      area: { left: 128, right: LETTER.pixels - 110, top: 96, bottom: LETTER_ROWS * (last ? 0.8 : 0.93) },
    });
    leaf.setWriting(writing, LETTER.pixels, LETTER_ROWS);
    // Videokartaga oldindan yuklanadi: varaq ochilganda harakat to'xtab qolmaydi.
    renderer.initTexture(leaf.uniforms.uInk.value);
    renderer.initTexture(leaf.uniforms.uWhen.value);
    leaf.mesh.visible = i === 0;
    scene.add(leaf.mesh);
    return { letter: leaf, page: writing, track: makePenTrack(writing.path) };
  });
  let { letter, page, track } = leaves[0]; // qo'ldagi varaq
  const letterHome = new Vector3(0, -0.24, -0.037);
  letter.mesh.position.copy(letterHome);

  const pen = createPen();
  letter.mesh.add(pen);
  const heart = new Mesh(heartGeometry(0.2, 0.1), waxMaterial());
  heart.castShadow = true;
  heart.visible = false;
  leaves[leaves.length - 1].letter.mesh.add(heart);

  const particles = createParticles(innerWidth < 700 ? 140000 : 200000);
  particles.uniforms.uMotion.value = calm ? 0 : 1;
  scene.add(particles.points);
  // Shaxsiy rasm qo'yilmagan bo'lsa, zarralar atirgulga yig'iladi.
  const cloud = Promise.all(["rasm.jpg", "relyef.png", "fon.jpg"].map(loadImage)).then(([image, relief, back]) =>
    image ? pictureCloud(image, relief, back, particles.count) : roseCloud(particles.count));

  // ── Animatsiya navbati ────────────────────────────────────────────────
  const running = new Set();
  const animate = (seconds, draw, curve = ease.inOut) =>
    new Promise((resolve) => {
      running.add({ time: 0, seconds, draw, curve, resolve });
      draw(0);
    });
  const wait = (seconds) => animate(seconds, () => {});

  const views = {
    sealed: { width: 3.75, height: 3.1, y: 0, z: 0.1, tilt: 0.27 },
    opened: { width: 3.75, height: 5.0, y: 0.95, z: 0.1, tilt: 0.2 },
    letter: { width: 3.06, height: 5.3, y: -0.28, z: 2, tilt: 0.02 },
    heart: { width: 3.6, height: 4.2, y: 0, z: 2.6, tilt: 0 },
    picture: { width: 3.5, height: PICTURE_HEIGHT + 0.75, y: 0, z: 2.6, tilt: 0 },
  };
  const view = { ...views.sealed };
  const moveView = (name, seconds) => {
    const from = { ...view };
    return animate(seconds, (k) => {
      for (const key of Object.keys(view)) view[key] = lerp(from[key], views[name][key], k);
    });
  };

  const stageElement = $("stage");
  const orbit = new Orbit(stageElement);
  const hint = (text) => {
    $("hint").textContent = text;
    $("hint").classList.toggle("on", Boolean(text));
  };

  let phase = "sealed";
  let letterInside = true; // xat kanvert bilan birga aylanadi
  let penTime = -10;
  let finishWriting = false;
  let turnPage = null;
  let ripple = -1;

  const open = async () => {
    if (phase !== "sealed") return;
    phase = "opening";
    orbit.enabled = false;
    $("seal").hidden = true;
    hint("");
    const pose = { yaw: orbit.yaw - Math.round(orbit.yaw / (Math.PI * 2)) * Math.PI * 2, pitch: orbit.pitch };
    orbit.reset();
    await animate(0.5, (k) => {
      orbit.yaw = pose.yaw * (1 - k);
      orbit.pitch = pose.pitch * (1 - k);
    });
    letterInside = false;
    animate(1.8, (k) => envelope.setCrack(ease.out(clamp(k * 6)), k * 1.8), ease.linear);
    await wait(0.42);
    moveView("opened", 2.4);
    await animate(1.75, (k) => envelope.setFlap(k, Math.sin(Math.min(1, k * 1.15) * Math.PI) * -0.75));
    const bed = letterHome.z + envelope.group.position.z;
    letter.mesh.rotation.set(0, 0, 0);
    await animate(1.35, (k) => {
      // Xat cho'ntak og'zida tayanib og'adi: yon buklamalarni ham, qopqoq uchini ham teshmaydi.
      const y = lerp(letterHome.y, 1.95, k);
      const lean = 0.14 * smooth(0.85, 1.5, y);
      letter.mesh.rotation.x = lean;
      letter.mesh.position.set(0, y, bed + (y - 1) * lean + 0.3 * smooth(1.72, 1.95, y));
    });
    moveView("letter", 2.3);
    const down = envelope.group.position;
    animate(2.3, (k) => {
      down.y = -0.75 * k;
      down.z = 0.02 + 0.34 * k;
      envelope.group.rotation.z = -0.07 * k;
    });
    const rise = letter.mesh.position.clone();
    animate(2.1, (k) => {
      letter.mesh.position.set(0, lerp(rise.y, 0, k), lerp(rise.z, 2, k));
      letter.mesh.rotation.x = 0.14 * (1 - k) - 0.3 * Math.sin(k * Math.PI);
    });
    await animate(2.7, (k) => {
      const top = ease.inOut(clamp((k - 0.08) / 0.56));
      const low = ease.inOut(clamp((k - 0.4) / 0.6));
      letter.setFold(lerp(Math.PI, 0.1, top), lerp(Math.PI, 0.08, low), 0.05 * smooth(0.5, 1, k));
    }, ease.linear);
    $("letter").hidden = false;
    await fanOut();
    for (let i = 0; i < leaves.length; i += 1) {
      if (i) await turnTo(i);
      await write();
      if (i < leaves.length - 1) await untilTurned();
    }
    await showHeart();
  };

  /** Keyingi varaqlar birinchisining ostidan sal chiqib turadi. */
  const slant = (i) => (i % 2 ? 1 : -1) * 0.011;
  const fanOut = async () => {
    const under = leaves.slice(1).map((leaf) => leaf.letter);
    for (const { mesh, setFold } of under) {
      setFold(0.1, 0.08, 0.05);
      mesh.visible = true;
    }
    if (under.length) {
      await animate(0.45, (k) => under.forEach(({ mesh }, n) => {
        mesh.position.set(slant(n + 1) * 2.2 * k, -0.012 * (n + 1) * k, 2 - 0.022 * (n + 1));
        mesh.rotation.z = slant(n + 1) * k;
      }));
    }
  };

  const untilTurned = async () => {
    phase = "reading";
    hint("Keyingi varaq uchun bosing");
    await new Promise((resolve) => {
      turnPage = resolve;
    });
    phase = "turning";
    hint("");
  };

  /** O'qilgan varaq ko'tarilib chapga ketadi, ostidagisi oldinga chiqadi. */
  const turnTo = async (i) => {
    const gone = letter.mesh;
    ({ letter, page, track } = leaves[i]);
    const { mesh } = letter;
    const from = mesh.position.clone();
    const away = Math.max(views.letter.width, views.letter.height * camera.aspect) / 2 + LETTER.width;
    animate(1.25, (k) => {
      gone.position.set(-away * k, 0.3 * k, 2 + 0.5 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5));
      gone.rotation.set(0, 0.32 * Math.sin(k * Math.PI), 0.2 * k);
    }).then(() => {
      gone.visible = false;
    });
    await wait(0.45);
    await animate(0.6, (k) => {
      mesh.position.set(from.x * (1 - k), from.y * (1 - k), lerp(from.z, 2, k));
      mesh.rotation.z = slant(i) * (1 - k);
    });
  };

  const penSpot = new Vector3();
  const penGoal = new Vector3();
  const movePen = (away, dt, time = penTime) => {
    const { x, y, lift } = track(time);
    letter.pointAt(clamp(x / LETTER.pixels), clamp(y / LETTER_ROWS), penGoal);
    penGoal.z += 0.004 + lift * 0.1 + away * 1.1;
    penGoal.x += away * 2.6;
    penGoal.y -= away * 1.3;
    penSpot.lerp(penGoal, dt === undefined ? 1 : damp(38, dt));
    pen.position.copy(penSpot);
  };

  const write = async () => {
    phase = "writing";
    finishWriting = false;
    const { uPen } = letter.uniforms;
    let penGone;
    if (!calm) {
      hint("Tezroq o‘qish uchun bosing");
      penTime = 0;
      letter.mesh.add(pen);
      movePen(1);
      pen.visible = true;
      await animate(0.95, (k) => movePen(1 - k), ease.out);
      const seconds = clamp(page.length / 1900, 7, 24);
      await new Promise((resolve) => {
        const pass = (dt) => {
          penTime = Math.min(page.length, penTime + (page.length / seconds) * dt);
          movePen(0, dt);
          if (!finishWriting && penTime < page.length) return true;
          resolve();
          return false;
        };
        running.add({ pass });
      });
      const stop = penTime;
      penGone = animate(0.9, (k) => movePen(k, undefined, stop), ease.in).then(() => {
        pen.visible = false;
      });
    }
    const from = Math.max(0, penTime);
    penTime = -1;
    hint("");
    await animate(finishWriting || calm ? 0.8 : 1.4, (k) => {
      uPen.value = lerp(from, page.length + 3000, k);
    }, ease.linear);
    uPen.value = 1e6;
    await penGone;
  };

  const showHeart = async () => {
    letter.pointAt(HEART_SPOT.u, HEART_SPOT.v, heart.position);
    heart.visible = true;
    await animate(0.8, (k) => heart.scale.setScalar(Math.max(0.001, k * (1 + 0.5 * Math.sin(k * Math.PI)))), ease.out);
    phase = "heart";
    $("heart").hidden = false;
    hint("Yurakchani bosing");
  };

  const finale = async () => {
    if (phase !== "heart") return;
    phase = "finale";
    $("heart").hidden = true;
    hint("");
    particles.setCloud(await cloud);
    const { points, uniforms } = particles;
    points.position.set(0, 0, views.heart.z);
    letter.mesh.updateMatrixWorld();
    particles.setOrigin((u, v, out) => letter.pointAt(u, v, out).applyMatrix4(letter.mesh.matrixWorld).sub(points.position));
    uniforms.uSource.value.copy(heart.position).applyMatrix4(letter.mesh.matrixWorld).sub(points.position);
    letter.uniforms.uSource.value.set(HEART_SPOT.u, 1 - HEART_SPOT.v, 0);
    points.visible = true;
    letter.mesh.castShadow = false;
    await animate(0.55, (k) => heart.scale.setScalar(1 + 0.35 * Math.sin(k * Math.PI)));
    const rest = envelope.group.position.z;
    animate(2.4, (k) => {
      setNight(k);
      // Kanvert qorong'ida mato ostiga cho'kadi.
      envelope.group.position.z = rest - 1.8 * smooth(0.35, 1, k);
    });
    animate(2.3, (k) => {
      letter.uniforms.uDissolve.value = k;
      heart.scale.setScalar(Math.max(0.001, 1 - smooth(0.05, 0.3, k)));
    }, ease.linear).then(() => {
      letter.mesh.visible = false;
    });
    moveView("heart", 3.2);
    await animate(3.9, (k) => {
      uniforms.uRise.value = k;
    }, ease.linear);
    envelope.group.visible = false;
    backdrop.position.z = -4;
    renderer.shadowMap.enabled = false;
    for (let i = 0; i < 3; i += 1) {
      await animate(0.95, (k) => {
        uniforms.uBeat.value = Math.exp(-(((k - 0.2) / 0.09) ** 2)) + 0.6 * Math.exp(-(((k - 0.48) / 0.1) ** 2));
      }, ease.linear);
    }
    moveView("picture", 3.6);
    await animate(calm ? 1.6 : 4.4, (k) => {
      uniforms.uForm.value = k;
    }, ease.linear);
    phase = "free";
    orbit.reset();
    orbit.idle = 0;
    orbit.enabled = orbit.free = true;
    orbit.maxPitch = 1.45;
    $("again").hidden = false;
    hint("Barmog‘ingiz bilan suring — aylanadi");
    setTimeout(() => hint(""), 6500);
  };

  // ── Boshqaruv ─────────────────────────────────────────────────────────
  const spot = new Vector3();
  const pointer = new Vector2();
  /** Yozilayotgan matn darrov to'liq chiqadi, o'qib bo'lingan varaq esa almashadi. */
  const advance = () => {
    if (phase === "writing") finishWriting = true;
    if (phase === "reading") turnPage();
  };
  orbit.onTap = (event) => {
    advance();
    if (phase !== "free") return;
    // Bosilgan joydan to'lqin tarqaladi.
    pointer.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
    spot.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position);
    spot.multiplyScalar((particles.points.position.z - camera.position.z) / spot.z).add(camera.position);
    particles.points.worldToLocal(spot);
    particles.uniforms.uRipple.value.set(spot.x, spot.y, 0);
    ripple = 0;
  };
  $("seal").addEventListener("click", open);
  $("heart").addEventListener("click", finale);
  $("again").addEventListener("click", () => location.reload());
  addEventListener("keydown", (event) => {
    if (!event.repeat && (event.key === "Enter" || event.key === " ")) advance();
    const turn = { ArrowLeft: [-0.18, 0], ArrowRight: [0.18, 0], ArrowUp: [0, -0.14], ArrowDown: [0, 0.14] }[event.key];
    if (!turn || !orbit.enabled) return;
    event.preventDefault();
    orbit.idle = 0;
    orbit.yaw += turn[0];
    orbit.pitch = clamp(orbit.pitch + turn[1], -orbit.maxPitch, orbit.maxPitch);
  });

  const resize = () => {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    particles.uniforms.uPixels.value = (innerHeight * ratio) / (2 * Math.tan((FOV * Math.PI) / 360));
  };
  addEventListener("resize", resize);
  resize();

  const placeButton = (button, mesh, radius) => {
    if (button.hidden) return;
    mesh.getWorldPosition(spot);
    const far = camera.position.distanceTo(spot);
    spot.project(camera);
    const size = Math.max(56, (radius * 2 * innerHeight) / (2 * Math.tan((FOV * Math.PI) / 360) * far));
    button.style.width = button.style.height = `${size}px`;
    button.style.transform = `translate(${((spot.x + 1) / 2) * innerWidth - size / 2}px, ${((1 - spot.y) / 2) * innerHeight - size / 2}px)`;
  };

  let clock = 0;
  let before = performance.now();
  let load = 16;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const raw = now - before;
    before = now;
    const dt = Math.min(raw / 1000, 0.1);
    clock += dt;

    // Sekin qurilmada tiniqlik biroz kamayadi, harakat ravon qoladi.
    if (raw < 400) load += (raw - load) * 0.03;
    if (load > 34 && ratio > 1) {
      ratio = Math.max(1, ratio * 0.8);
      load = 16;
      resize();
    }

    for (const item of running) {
      if (item.pass) {
        if (!item.pass(dt)) running.delete(item);
        continue;
      }
      item.time += dt;
      const k = Math.min(1, item.time / item.seconds);
      item.draw(item.curve(k));
      if (k === 1) {
        running.delete(item);
        item.resolve();
      }
    }

    orbit.step(dt);
    if (phase === "sealed" && !orbit.dragging && orbit.idle > 2.2) orbit.settle(2.4, dt, Math.PI);
    if (phase === "free" && !orbit.dragging && orbit.idle > 9) orbit.settle(0.7, dt, Math.PI * 2);
    const sway = calm ? 0 : 1;

    if (phase === "sealed" || phase === "opening") {
      const { group } = envelope;
      group.rotation.set(orbit.pitch, orbit.yaw, 0);
      group.position.z = 0.02 + Math.abs(Math.sin(orbit.yaw)) * 1.62 + Math.abs(Math.sin(orbit.pitch)) * 1.12;
      if (letterInside) {
        letter.mesh.position.copy(letterHome).applyEuler(group.rotation).add(group.position);
        letter.mesh.rotation.copy(group.rotation);
      }
      if (phase === "sealed") {
        $("seal").hidden = Math.cos(orbit.yaw) * Math.cos(orbit.pitch) < 0.35;
      }
    }
    if (penTime >= 0) letter.uniforms.uPen.value = penTime;
    if (phase === "heart") {
      const beat = (clock * 0.95) % 1;
      heart.scale.setScalar(1 + sway * (0.13 * Math.exp(-(((beat - 0.15) / 0.07) ** 2)) + 0.08 * Math.exp(-(((beat - 0.38) / 0.08) ** 2))));
    }

    if (particles.points.visible) {
      const { points, uniforms } = particles;
      uniforms.uTime.value = clock;
      if (ripple >= 0) {
        ripple = ripple + dt > 3 ? -1 : ripple + dt;
        uniforms.uRipple.value.z = ripple;
      }
      const drift = phase === "free" ? smooth(0.5, 3, orbit.idle) * sway : 0;
      points.rotation.set(orbit.pitch + Math.sin(clock * 0.43) * 0.06 * drift, orbit.yaw + Math.sin(clock * 0.31) * 0.26 * drift, 0);
      points.position.set(orbit.shift.x, orbit.shift.y, views.picture.z);
    }

    const slope = Math.tan((FOV * Math.PI) / 360);
    const far = Math.max(view.height / 2 / slope, view.width / 2 / (slope * camera.aspect)) / orbit.zoom;
    orbit.unit = (2 * far * slope) / innerHeight;
    const glide = orbit.free ? 0 : sway;
    camera.position.set(
      Math.sin(clock * 0.27) * 0.12 * glide,
      view.y - Math.sin(view.tilt) * far + Math.sin(clock * 0.21) * 0.07 * glide,
      view.z + Math.cos(view.tilt) * far,
    );
    camera.lookAt(0, view.y, view.z);
    camera.updateMatrixWorld();

    placeButton($("seal"), envelope.seal, envelope.sealRadius);
    placeButton($("heart"), heart, 0.24);
    renderer.render(scene, camera);
  };

  setNight(0);
  renderer.compile(scene, camera);
  requestAnimationFrame((now) => {
    before = now;
    frame(now);
    document.documentElement.dataset.mode = "3d";
    $("seal").hidden = false;
    hint("Aylantirib ko‘ring, so‘ng muhrni bosing");
  });
};

start().catch((error) => {
  console.error(error);
  document.documentElement.dataset.mode = "plain";
  $("letter").hidden = false;
});
