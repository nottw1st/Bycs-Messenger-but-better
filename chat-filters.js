// Filter lens and gestures from nottw1st/Untis-Pro at 9ad2f27.
(() => {
function resistLensPull(distance, limit) {
    return distance / (1 + Math.abs(distance) / limit);
}
function stretchLens(top, height, pull, railHeight) {
    const pressedGrowth = Math.max(0, railHeight + 10 - height);
    const growth = pressedGrowth + resistLensPull(Math.abs(pull), 48) * .72;
    return [
        top - growth / 2,
        height + growth
    ];
}
function createLensSpring(paint) {
    let pose = [
        0,
        0,
        0,
        0,
        50,
        0
    ];
    let target = pose;
    const velocity = [
        0,
        0,
        0,
        0,
        0,
        0
    ];
    let frame = 0;
    let lastTime = 0;
    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = 0;
        velocity.fill(0);
    }
    function tick(time) {
        let remaining = lastTime ? Math.min((time - lastTime) / 1000, .032) : 1 / 120;
        lastTime = time;
        while(remaining > 0){
            const step = Math.min(remaining, 1 / 120);
            for(let i = 0; i < pose.length; i++){
                velocity[i] += (360 * (target[i] - pose[i]) - 21 * velocity[i]) * step;
                pose[i] += velocity[i] * step;
            }
            remaining -= step;
        }
        if (pose.every((value, i)=>Math.abs(value - target[i]) < .05 && Math.abs(velocity[i]) < .25)) {
            stop();
            pose = [
                ...target
            ];
            paint(pose);
            return;
        }
        paint(pose);
        frame = requestAnimationFrame(tick);
    }
    return {
        press () {
            velocity[1] -= 210;
            velocity[3] += 420;
        },
        move (next, immediate = false) {
            target = next;
            if (immediate || !pose[2]) {
                stop();
                pose = [
                    ...target
                ];
                paint(pose);
            } else if (!frame && pose.some((value, i)=>Math.abs(value - target[i]) >= .05 || velocity[i] !== 0)) {
                frame = requestAnimationFrame(tick);
            }
        },
        stop
    };
}

const margin = 48;
const vertexShader = `
attribute vec2 a_position;
varying vec2 v_point;
void main() {
  v_point = a_position * vec2(.5, -.5) + .5;
  gl_Position = vec4(a_position, 0., 1.);
}`;
const fragmentShader = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_point;
uniform sampler2D u_labels;
uniform vec2 u_size, u_rail, u_light;
uniform vec3 u_tones;
uniform vec4 u_lens;
uniform float u_held, u_corner;

vec2 capsuleVector(vec2 centered, vec2 size) {
  float radius = min(size.x, size.y) * .5;
  if (u_corner >= 0.) radius = min(radius, u_corner);
  vec2 halfLine = size * .5 - radius;
  return centered - clamp(centered, -halfLine, halfLine);
}

void main() {
  vec2 center = u_lens.xy + u_lens.zw * .5;
  bool button = u_corner >= 0.;
  vec2 point = v_point * u_size - (button ? 0. : ${margin}.) - center;
  vec2 outward = capsuleVector(point, u_lens.zw);
  float radius = min(u_lens.z, u_lens.w) * .5;
  if (button) radius = min(u_corner, radius);
  float distanceToAxis = length(outward);
  float depth = radius - distanceToAxis;
  if (depth < -1.) discard;

  // The curved rim increases the surface angle. Trace one ray through water (n ≈ 1.33).
  vec2 rimDirection = outward / max(distanceToAxis, .001);
  float curvature = smoothstep(0., radius, distanceToAxis);
  float bevel = pow(curvature, 2.8);
  vec3 normal = normalize(vec3(rimDirection * (curvature * .28 + bevel * 2.8), 1.));
  vec3 ray = refract(vec3(0., 0., -1.), normal, .75);
  // Limit optical thickness on a small round control so the rim cannot repeat its icon.
  float thickness = min(16. + 10. * u_held, u_rail.x * .21);
  vec2 samplePoint = center + point / mix(1.035, 1.13, u_held) + ray.xy / -ray.z * thickness;
  float railDistance = length(capsuleVector(samplePoint - u_rail * .5, u_rail)) - (button ? radius : u_rail.y * .5);
  float insideRail = 1. - smoothstep(-.8, .7, railDistance);
  float railEdge = exp(-abs(railDistance + .8) * 1.12);
  float material = mix(u_tones.y, u_tones.x, insideRail);
  material = mix(material, mix(.23, .86, step(.5, u_tones.x)), railEdge * .23);
  vec2 uv = samplePoint / u_rail;
  float insideTexture = step(0., uv.x) * step(0., uv.y) * step(uv.x, 1.) * step(uv.y, 1.);
  float ink = texture2D(u_labels, uv).a * insideTexture * u_held;

  // Grazing angles reflect more light. Two directional sources keep the rim achromatic.
  float fresnel = .0204 + .9796 * pow(1. - normal.z, 5.);
  vec2 topDirection = normalize(vec2(u_light.x, -1. + u_light.y * .35));
  float top = pow(max(dot(rimDirection, topDirection), 0.), 6.);
  float bottom = pow(max(dot(rimDirection, -topDirection), 0.), 9.);
  float crestOffset = (depth - 1.05) / .95;
  float skirtOffset = (depth - 3.4) / 2.4;
  float crest = exp(-crestOffset * crestOffset);
  float skirt = exp(-skirtOffset * skirtOffset);
  float reflection = min(.83, fresnel * (.35 + top * .56 + bottom * .32) + crest * (.13 + top * .42 + bottom * .25));
  // On white, the bright reflection disappears into the rail. Put the
  // refracted shadow at the outer contour so the full silhouette stays visible.
  float daylight = smoothstep(.45, .9, u_tones.x);
  float outerEdge = exp(-depth * depth / .82);
  material *= 1. - skirt * (.095 + .12 * bottom) * mix(.18, .28, daylight);
  material = mix(material, 1., reflection);
  material *= 1. - daylight * outerEdge * (.31 + .09 * bottom - .07 * top);
  material = mix(material, 1., daylight * crest * (.45 + .35 * top));
  material = mix(material, u_tones.z, ink);
  // Keep the glass clear over dark surfaces while retaining the rim and refracted labels.
  float darkCoverage = max(mix(.18, .3, u_held), max(reflection, ink));
  float alpha = smoothstep(-.7, .7, depth) * mix(darkCoverage, mix(.91, 1., u_held), daylight);
  // Preserve the button's tint, native emoji, images and text above the glass.
  if (button) {
    float glint = min(.87, reflection + railEdge * .12 + crest * .12);
    alpha = smoothstep(-.7, .7, depth) * max(glint, skirt * .16 + .045 + u_held * .055);
    material = mix(material, 1., glint);
  }
  gl_FragColor = vec4(vec3(material), alpha);
}`;
function compile(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
}
function drawLabels(context, rail, buttons) {
    const railBox = rail.getBoundingClientRect();
    const left = railBox.left + rail.clientLeft;
    const top = railBox.top + rail.clientTop;
    for (const button of buttons){
        const text = button.querySelector('span');
        const icon = button.querySelector('svg');
        if (text) {
            const box = text.getBoundingClientRect();
            const font = getComputedStyle(text);
            context.font = `${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
            const metrics = context.measureText(text.textContent);
            const baseline = (metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2 || parseFloat(font.fontSize) * .28;
            context.textAlign = 'center';
            context.fillText(text.textContent, box.left - left + box.width / 2, box.top - top + box.height / 2 + baseline);
        }
        if (icon) {
            const box = icon.getBoundingClientRect();
            const view = icon.viewBox.baseVal;
            if (!view.width || !view.height) continue;
            context.save();
            context.translate(box.left - left, box.top - top);
            context.scale(box.width / view.width, box.height / view.height);
            context.lineWidth = Number(icon.getAttribute('stroke-width')) || 1.7;
            context.lineCap = 'round';
            context.lineJoin = 'round';
            for (const shape of icon.querySelectorAll('path, circle')){
                context.save();
                const transforms = shape.transform.baseVal;
                for (let i=0;i<transforms.numberOfItems;i++) {
                    const {a,b,c,d,e,f} = transforms.getItem(i).matrix;
                    context.transform(a,b,c,d,e,f);
                }
                if (shape.tagName === 'path') {
                    context.stroke(new Path2D(shape.getAttribute('d') ?? ''));
                } else {
                    const circle = shape;
                    context.beginPath();
                    context.arc(circle.cx.baseVal.value, circle.cy.baseVal.value, circle.r.baseVal.value, 0, 2 * Math.PI);
                    context.stroke();
                }
                context.restore();
            }
            context.restore();
        }
    }
}
function createWaterLens(canvas,renderCanvas,buttonMode=false) {
    const surface = canvas.getContext('2d',{alpha:true});
    const gl = renderCanvas.getContext('webgl', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false
    });
    const labels = document.createElement('canvas');
    const context = labels.getContext('2d');
    if (!surface || !gl?.getContextAttributes()?.alpha || !context) return undefined;
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexShader);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentShader);
    const program = gl.createProgram();
    const buffer = gl.createBuffer();
    const texture = gl.createTexture();
    const dispose = ()=>{
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        gl.deleteProgram(program);
        gl.deleteBuffer(buffer);
        gl.deleteTexture(texture);
    };
    if (!vertex || !fragment || !program || !buffer || !texture) {
        dispose();
        return undefined;
    }
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        dispose();
        return undefined;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
        -1,
        -1,
        1,
        -1,
        -1,
        1,
        1,
        1
    ]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    canvas.style.setProperty('--water-margin', `${margin}px`);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const size = gl.getUniformLocation(program, 'u_size');
    const railSize = gl.getUniformLocation(program, 'u_rail');
    const tones = gl.getUniformLocation(program, 'u_tones');
    const lens = gl.getUniformLocation(program, 'u_lens');
    const light = gl.getUniformLocation(program, 'u_light');
    const held = gl.getUniformLocation(program, 'u_held');
    const corner = gl.getUniformLocation(program, 'u_corner');
    return {
        sync (rail, buttons, radius=-1) {
            const width = rail.clientWidth;
            const height = rail.clientHeight;
            if (!width || !height) return;
            const density = buttonMode ? Math.min(2, 1024 / Math.max(width,height)) :
                Math.min(3, Math.max(2, (window.devicePixelRatio || 1) * 1.5));
            const labelDensity = Math.min(4, gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(width, height));
            const outputWidth = width + (buttonMode ? 0 : margin * 2);
            const outputHeight = height + (buttonMode ? 0 : margin * 2);
            labels.width = buttonMode ? 1 : Math.ceil(width * labelDensity);
            labels.height = buttonMode ? 1 : Math.ceil(height * labelDensity);
            context.setTransform(labels.width / width, 0, 0, labels.height / height, 0, 0);
            drawLabels(context, rail, buttons);
            renderCanvas.width = canvas.width = Math.ceil(outputWidth * density);
            renderCanvas.height = canvas.height = Math.ceil(outputHeight * density);
            surface.globalCompositeOperation = 'copy';
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
            gl.uniform2f(size, outputWidth, outputHeight);
            gl.uniform2f(railSize, width, height);
            gl.uniform1f(corner,radius);
            const css = getComputedStyle(rail);
            const tone = (property)=>Number(css.getPropertyValue(property)) / 255;
            gl.uniform3f(tones, tone('--nav-rail-tone'), tone('--nav-frame-tone'), tone('--nav-ink-tone'));
        },
        paint (pose, dragging) {
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform4f(lens, pose[0], pose[1], pose[2], pose[3]);
            gl.uniform2f(light, (pose[4] - 50) / 53, pose[5] / 28);
            gl.uniform1f(held, Number(dragging));
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            // Composite the original Untis shader through 2D for dark-mode compatibility.
            surface.drawImage(renderCanvas,0,0);
        },
        dispose
    };
}

function listenForTouchDrag(rail, handlers) {
    let touchId = null;
    const changedTouch = (event)=>Array.from(event.changedTouches).find((touch)=>touch.identifier === touchId);
    function cancel() {
        if (touchId === null) return;
        touchId = null;
        handlers.finish();
    }
    function start(event) {
        if (event.touches.length !== 1) return cancel();
        const touch = event.changedTouches[0];
        if (touch && handlers.start(touch.target, touch.clientX, touch.clientY)) touchId = touch.identifier;
    }
    function move(event) {
        if (event.touches.length !== 1) return cancel();
        const touch = changedTouch(event);
        if (touch && handlers.move(touch.clientX, touch.clientY) && event.cancelable) event.preventDefault();
    }
    function end(event) {
        const touch = changedTouch(event);
        if (!touch) return;
        touchId = null;
        if (handlers.finish(touch.clientX) && event.cancelable) event.preventDefault();
    }
    function cancelTouch(event) {
        if (changedTouch(event)) cancel();
    }
    rail.addEventListener('touchstart', start, {
        passive: true
    });
    rail.addEventListener('touchmove', move, {
        passive: false
    });
    rail.addEventListener('touchend', end, {
        passive: false
    });
    rail.addEventListener('touchcancel', cancelTouch);
    return ()=>{
        rail.removeEventListener('touchstart', start);
        rail.removeEventListener('touchmove', move);
        rail.removeEventListener('touchend', end);
        rail.removeEventListener('touchcancel', cancelTouch);
    };
}

const rail = document.querySelector(".chat-filters");
const sidebar = rail.closest("aside");
const thumb = rail.querySelector(".filter-thumb");
const canvas = rail.querySelector("canvas");
const renderCanvas = document.createElement("canvas");
const buttons = new Map([...rail.querySelectorAll("button")].map(b => [b.value,b]));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const flat = matchMedia("(prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more)");
const canClipLabels = CSS.supports("clip-path", 'path(evenodd, "M0 0 H10 V10 Z")');
let glass, useOptics, optics, drag, lastPose, skipClick, segments;
let labelBoxes = [];
let leftLimit, rightLimit;
let selected = rail.dataset.filter;

function paintOptics(pose,dragging,host=rail,lens=optics,labels=labelBoxes) {
    const refracting = Boolean(lens && dragging && canClipLabels && !reduceMotion.matches);
    if (refracting) {
        const [left,top,width,height] = pose;
        const radius = Math.min(width,height) / 2;
        const corner = `A${radius} ${radius} 0 0 1`;
        for (const {label,box} of labels) {
            const x = left - box.left, y = top - box.top;
            const right = x + width, bottom = y + height;
            // The outer rectangle keeps the normal label visible outside the lens.
            const inside = [
                `M${x+radius} ${y} H${right-radius} ${corner} ${right} ${y+radius}`,
                `V${bottom-radius} ${corner} ${right-radius} ${bottom}`,
                `H${x+radius} ${corner} ${x} ${bottom-radius}`,
                `V${y+radius} ${corner} ${x+radius} ${y} Z`
            ].join(" ");
            const outside = `M-2 -2 H${box.width+2} V${box.height+2} H-2 Z`;
            label.style.setProperty("--lens-label-clip",`path(evenodd, "${outside} ${inside}")`);
        }
    }
    host.toggleAttribute("data-refracting",refracting);
    lens?.paint(pose,refracting);
}

function drawSurface(canvas,thumb,[left,y,width,h,lx,ly]) {
    Object.assign(thumb.style,{left:left+"px", top:y+"px", width:width+"px", height:h+"px"});
    const clipX = left + margin;
    const clipY = y + margin;
    canvas.style.clipPath = `inset(${clipY}px calc(100% - ${clipX + width}px) calc(100% - ${clipY + h}px) ${clipX}px round ${Math.min(width,h) / 2}px)`;
    thumb.style.setProperty("--lens-light-x",lx+"%");
    thumb.style.setProperty("--lens-light-y",ly+"%");
}

const spring = createLensSpring(([x,y,w,h,lx,ly]) => {
    // The iPad and desktop sidebars clip their contents. Keep the rendered
    // lens inside the padded viewport even when the spring overshoots.
    const width = Math.min(w, rightLimit - leftLimit);
    const left = Math.max(leftLimit, Math.min(x + (w - width) / 2, rightLimit - width));
    const pose = [left,y,width,h,lx,ly];
    lastPose = pose;
    drawSurface(canvas,thumb,pose);
    paintOptics(pose,drag?.moved);
});
function position(s,pose,immediate=false) {
    const extra = glass ? 4 : 0;
    spring.move(pose ?? [s.left,s.top-extra/2,s.width,s.height+extra,45,0], immediate || !glass || reduceMotion.matches);
}
function measure() {
    const box = rail.getBoundingClientRect();
    const clip = sidebar.getBoundingClientRect();
    const origin = box.left + rail.clientLeft;
    const originTop = box.top + rail.clientTop;
    leftLimit = Math.max(-margin + 3, clip.left - origin + 5);
    rightLimit = Math.min(rail.clientWidth + margin - 3, clip.right - origin - 5);
    segments = [...buttons].map(([tab,b]) => {
        const rect = b.getBoundingClientRect();
        return {tab,left:rect.left-origin,top:rect.top-originTop,width:rect.width,height:rect.height};
    });
    labelBoxes = [...rail.querySelectorAll("button > :is(span,svg)")].map(label => {
        const rect = label.getBoundingClientRect();
        return {label,box:{left:rect.left-origin,top:rect.top-originTop,width:rect.width,height:rect.height}};
    });
    optics?.sync(rail,buttons.values());
    if (!drag || !lastPose) position(segments.find(s=>s.tab===selected),undefined,true);
    else paintOptics(lastPose,drag.moved);
}
function configure() {
    const {glass: preference} = document.documentElement.dataset;
    glass = preference !== "off" && !flat.matches;
    document.documentElement.toggleAttribute("data-liquid-buttons",glass);
    const enabled = glass;
    if (enabled !== useOptics) {
        useOptics = enabled;
        optics?.dispose();
        optics = enabled ? createWaterLens(canvas,renderCanvas) : undefined;
        rail.toggleAttribute("data-optics",Boolean(optics));
    }
    measure();
}
function setHoverTab(tab) {rail.dataset.dragging = String(tab !== null);}
function onSelect(tab) {
    selected = rail.dataset.filter = tab;
    buttons.forEach((b,key)=>b.setAttribute("aria-pressed",String(key===tab)));
    position(segments.find(s=>s.tab===tab));
    rail.dispatchEvent(new Event("change"));
}
renderCanvas.addEventListener("webglcontextlost",event=>{
    event.preventDefault();
    optics=undefined;
    rail.removeAttribute("data-optics");
    rail.removeAttribute("data-refracting");
});
renderCanvas.addEventListener("webglcontextrestored",()=>{useOptics=undefined;configure();});
configure();
const observer = new ResizeObserver(measure);
observer.observe(rail);
buttons.forEach(b=>observer.observe(b));
flat.addEventListener("change",configure);
reduceMotion.addEventListener("change",measure);
window.addEventListener("bycs-preferences",configure);
function start(target, x, y, pointerId) {
    if (drag || !(target instanceof Element)) return false;
    skipClick = false;
    const button = target.closest('button');
    const segment = segments.find((item)=>buttons.get(item.tab) === button);
    if (!segment) return false;
    const canPull = glass && !reduceMotion.matches && segment.tab === selected && pointerId !== null;
    const railHeight = segment.height + 8;
    drag = {
        pointerId,
        x,
        y,
        segment,
        railHeight,
        moved: false,
        canPull
    };
    if (glass && !reduceMotion.matches) {
        const [top, height] = stretchLens(segment.top, segment.height, 0, railHeight);
        spring.press();
        position(segment, [
            segment.left - 4,
            top,
            segment.width + 8,
            height,
            45,
            0
        ]);
    }
    return true;
}
function dragPosition(gesture, clientX) {
    const segmentsInOrder = segments.filter((item)=>Math.abs(item.top - gesture.segment.top) < 1);
    const first = segmentsInOrder[0];
    const last = segmentsInOrder.at(-1);
    if (!first || !last) return {
        x: gesture.segment.left,
        target: gesture.segment
    };
    const requestedX = gesture.segment.left + clientX - gesture.x;
    const x = Math.max(first.left, Math.min(requestedX, last.left + last.width - gesture.segment.width));
    const center = x + gesture.segment.width / 2;
    const distance = (segment)=>Math.abs(center - segment.left - segment.width / 2);
    const target = segmentsInOrder.reduce((best, segment)=>distance(segment) < distance(best) ? segment : best);
    return {
        x,
        overflow: requestedX - x,
        target
    };
}
function move(pointerId, clientX, clientY, capture) {
    const gesture = drag;
    if (!gesture || gesture.pointerId !== pointerId) return false;
    if (!gesture.moved) {
        const horizontal = Math.abs(clientX - gesture.x);
        const vertical = Math.abs(clientY - gesture.y);
        if (!gesture.canPull && vertical >= 6 && vertical >= horizontal) return finish(pointerId);
        if (gesture.canPull ? Math.max(horizontal, vertical) < 5 : horizontal < 6 || horizontal <= vertical) return false;
        gesture.moved = true;
        skipClick = true;
        capture?.();
        if (lastPose) paintOptics(lastPose,true);
    }
    const { x, overflow = 0, target } = dragPosition(gesture, clientX);
    const segment = gesture.segment;
    if (glass && !reduceMotion.matches) {
        const pullY = resistLensPull(clientY - gesture.y, 52);
        const pullX = resistLensPull(overflow, 24);
        const [top, height] = stretchLens(segment.top, segment.height, clientY - gesture.y, gesture.railHeight);
        const stretchX = 8 + resistLensPull(Math.abs(clientX - gesture.x), 18) * .65 - (height - gesture.railHeight - 10) * .47;
        position(segment, [
            x + pullX - stretchX / 2,
            top,
            segment.width + stretchX,
            height,
            45 + resistLensPull(clientX - gesture.x, 33),
            4 + pullY * .30
        ]);
    } else {
        const extra = glass ? 4 : 0;
        position(segment, [
            x,
            segment.top - extra / 2,
            segment.width,
            segment.height + extra,
            45,
            0
        ]);
    }
    setHoverTab(target.tab);
    return true;
}
function finish(pointerId, clientX) {
    const gesture = drag;
    if (!gesture || gesture.pointerId !== pointerId) return false;
    drag = null;
    if (!gesture.moved) {
        const active = segments.find((item)=>item.tab === selected);
        if (active) position(active);
        return false;
    }
    if (lastPose) paintOptics(lastPose,false);
    const target = clientX === undefined ? segments.find((item)=>item.tab === selected) : dragPosition(gesture, clientX).target;
    setHoverTab(null);
    if (target) {
        position(target);
        if (clientX !== undefined && target.tab !== selected) onSelect(target.tab);
    }
    return true;
}
function movePointer(event) {
    if (event.pointerType === 'touch') return;
    if (drag) {
        move(event.pointerId, event.clientX, event.clientY, ()=>event.currentTarget.setPointerCapture(event.pointerId));
        return;
    }
    if (glass && event.pointerType === 'mouse' && !event.buttons && !reduceMotion.matches) {
        const segment = segments.find((item)=>item.tab === selected);
        const button = buttons.get(selected);
        const box = button?.getBoundingClientRect();
        if (!segment || !box) return;
        const x = (event.clientX - box.left) / box.width;
        const y = (event.clientY - box.top) / box.height;
        if (x >= 0 && x <= 1 && y >= 0 && y <= 1) {
            position(segment, [
                segment.left - 6 + (x - .5) * 10,
                segment.top - 7,
                segment.width + 12,
                segment.height + 14,
                12 + x * 76,
                -5 + y * 18
            ]);
        } else {
            position(segment);
        }
    }
}

listenForTouchDrag(rail,{
    start:(target,x,y)=>start(target,x,y,null),
    move:(x,y)=>move(null,x,y),
    finish:x=>finish(null,x)
});
rail.onpointerdown = e => {
    if (e.pointerType !== "touch" && e.button === 0 && e.isPrimary) start(e.target,e.clientX,e.clientY,e.pointerId);
};
rail.onpointermove = movePointer;
rail.onpointerup = e => finish(e.pointerId,e.clientX);
rail.onpointercancel = rail.onlostpointercapture = e => finish(e.pointerId);
rail.onpointerleave = e => {
    if (drag?.moved || drag?.pointerId === null) return;
    finish(e.pointerId);
    position(segments.find(s=>s.tab===selected));
};
rail.addEventListener("click",e=>{
    if (skipClick && e.detail !== 0) {skipClick=false;e.preventDefault();e.stopPropagation();}
},true);
buttons.forEach((b,tab)=>b.onclick=()=>onSelect(tab));

// Keep the gear's hit area stationary while its lens follows the pointer.
function installSettingsLens(button) {
    const surface = document.createElement("canvas");
    const renderer = document.createElement("canvas");
    const rim = document.createElement("i");
    const icon = button.querySelector("svg");
    rim.className = "filter-thumb";
    surface.setAttribute("aria-hidden","true");
    rim.setAttribute("aria-hidden","true");
    button.prepend(surface,rim);
    let lens, pointer, labels, size, enabled;
    const motion = createLensSpring(pose => {
        drawSurface(surface,rim,pose);
        paintOptics(pose,Boolean(pointer),button,lens,labels);
    });
    function rest(immediate=false) {
        if (size) motion.move([0,0,size,size,45,0],immediate || reduceMotion.matches);
    }
    function sync() {
        pointer = null;
        motion.stop();
        enabled = glass && !flat.matches;
        if (!enabled) {
            lens?.dispose();
            lens = undefined;
        } else if (!lens) lens = createWaterLens(surface,renderer);
        button.toggleAttribute("data-optics",Boolean(lens));
        button.toggleAttribute("data-lens",enabled);
        button.removeAttribute("data-refracting");
        size = button.clientWidth;
        if (!enabled || !size) return;
        const box = button.getBoundingClientRect();
        const rect = icon.getBoundingClientRect();
        labels = [{label:icon,box:{left:rect.left-box.left-button.clientLeft,top:rect.top-box.top-button.clientTop,width:rect.width,height:rect.height}}];
        lens?.sync(button,[button]);
        rest(true);
    }
    function pull(dx,dy) {
        const x = resistLensPull(dx,13);
        const y = resistLensPull(dy,13);
        const width = size+8+Math.abs(x)*.65;
        const height = size+8+Math.abs(y)*.65;
        motion.move([x+(size-width)/2,y+(size-height)/2,width,height,45+x*2,4+y]);
    }
    function release() {
        pointer = null;
        button.removeAttribute("data-refracting");
        rest();
    }
    button.addEventListener("pointerdown",e => {
        if (!enabled || !e.isPrimary || e.button !== 0 || reduceMotion.matches) return;
        pointer = {id:e.pointerId,x:e.clientX,y:e.clientY};
        motion.press();
        pull(0,0);
    });
    button.addEventListener("pointermove",e => {
        if (!enabled || reduceMotion.matches) return;
        if (pointer?.id === e.pointerId) pull(e.clientX-pointer.x,e.clientY-pointer.y);
        else if (!pointer && e.pointerType === "mouse" && !e.buttons) {
            const box = button.getBoundingClientRect();
            const x = (e.clientX-box.left)/box.width;
            const y = (e.clientY-box.top)/box.height;
            motion.move([-5+(x-.5)*8,-5+(y-.5)*8,size+10,size+10,12+x*76,-5+y*18]);
        }
    });
    button.addEventListener("pointerleave",release);
    for (const type of ["pointerup","pointercancel"]) window.addEventListener(type,e => {
        if (pointer?.id === e.pointerId) release();
    });
    window.addEventListener("blur",release);
    renderer.addEventListener("webglcontextlost",e => {
        e.preventDefault();
        lens = undefined;
        button.removeAttribute("data-optics");
        release();
    });
    renderer.addEventListener("webglcontextrestored",sync);
    window.addEventListener("bycs-preferences",sync);
    flat.addEventListener("change",sync);
    reduceMotion.addEventListener("change",sync);
    new ResizeObserver(sync).observe(button);
    sync();
}
installSettingsLens(document.getElementById("open-settings"));
// One movable optical surface for all other buttons, including newly rendered
// messages, menus and dialogs. Keep native button content and hit boxes fixed.
function installButtonLens() {
    const surface = document.createElement("canvas");
    surface.className = "button-water";
    surface.setAttribute("aria-hidden","true");
    const renderer = document.createElement("canvas");
    let lens, attempted = false, host, pointer, width, height, resting;
    const watch = new ResizeObserver(() => {
        if (host && (!host.isConnected || host.clientWidth !== width || host.clientHeight !== height)) reset();
    });
    function reset() {
        motion.stop();
        watch.disconnect();
        surface.remove();
        if (host) {
            for (const name of ["--water-pose","--light-x","--light-y"]) host.style.removeProperty(name);
            host.removeAttribute("data-water");
        }
        host = pointer = null;
    }
    const motion = createLensSpring(([left,top,w,h,lx,ly]) => {
        if (!host) return;
        if (!host.isConnected || (resting && w === width && h === height && left === 0 && top === 0)) return reset();
        const x = left+(w-width)/2, y = top+(h-height)/2;
        host.style.setProperty("--water-pose","translate("+x+"px,"+y+"px) scale("+w/width+","+h/height+")");
        host.style.setProperty("--light-x",lx+"%");
        host.style.setProperty("--light-y",ly+"%");
        lens?.paint([0,0,width,height,lx,ly],Boolean(pointer));
    });
    function activate(target) {
        if (!glass || reduceMotion.matches || !(target instanceof Element)) return false;
        const button = target.closest("button,.account-actions a");
        if (!button || button.matches(":disabled,[aria-disabled=true],#open-settings,.chat-filters button")) return false;
        resting = false;
        if (host === button) return true;
        reset();
        width = button.clientWidth;
        height = button.clientHeight;
        if (!width || !height) return false;
        host = button;
        if (!attempted) {
            attempted = true;
            lens = createWaterLens(surface,renderer,true);
        }
        if (lens) {
            const radius = Math.max(1,parseFloat(getComputedStyle(button).borderTopLeftRadius) || 1);
            lens.sync(button,[],radius);
            button.append(surface);
        }
        host.dataset.water = "hover";
        watch.observe(host);
        motion.move([0,0,width,height,45,0],true);
        return true;
    }
    function pull(dx,dy) {
        const x = resistLensPull(dx,10), y = resistLensPull(dy,10);
        const dw = 6+Math.abs(x)*.6, dh = 6+Math.abs(y)*.6;
        motion.move([x*.46-dw/2,y*.46-dh/2,width+dw,height+dh,45+x*3,4+y]);
    }
    function release() {
        if (!host || resting) return;
        pointer = null;
        resting = true;
        host.dataset.water = "return";
        motion.move([0,0,width,height,45,0]);
    }
    function hover(e) {
        if (pointer || e.buttons || e.pointerType !== "mouse" || !activate(e.target)) return;
        const box = host.getBoundingClientRect();
        const x = (e.clientX-box.left)/box.width, y = (e.clientY-box.top)/box.height;
        motion.move([-2+(x-.5)*4,-2+(y-.5)*4,width+4,height+4,12+x*76,-5+y*18]);
    }
    function press(e) {
        if (!activate(e.target)) return;
        pointer = {id:e.pointerId,x:e.clientX,y:e.clientY};
        host.dataset.water = "press";
        motion.press();
        pull(0,0);
    }
    document.addEventListener("pointerover",hover,true);
    document.addEventListener("pointerdown",e => {
        if (e.isPrimary && e.button === 0) press(e);
    },true);
    document.addEventListener("pointermove",e => {
        if (pointer && pointer.id === e.pointerId) pull(e.clientX-pointer.x,e.clientY-pointer.y);
        else hover(e);
    },true);
    document.addEventListener("pointerout",e => {
        if (host && host.contains(e.target) && !host.contains(e.relatedTarget)) release();
    },true);
    for (const type of ["pointerup","pointercancel"]) window.addEventListener(type,e => {
        if (pointer?.id === e.pointerId) release();
    },true);
    document.addEventListener("keydown",e => {
        if (!e.repeat && !pointer && (e.key === " " || e.key === "Enter")) press(e);
    },true);
    document.addEventListener("keyup",e => {
        if (pointer && pointer.id === undefined && (e.key === " " || e.key === "Enter")) release();
    },true);
    // Safari blurs an already focused button on pointerdown, before pointerup.
    document.addEventListener("focusout",e => {
        if (host === e.target && pointer?.id === undefined) release();
    },true);
    renderer.addEventListener("webglcontextlost",e => {
        e.preventDefault();
        lens = undefined;
        reset();
    });
    renderer.addEventListener("webglcontextrestored",() => { attempted = false; });
    window.addEventListener("blur",reset);
    window.addEventListener("bycs-preferences",reset);
    flat.addEventListener("change",reset);
    reduceMotion.addEventListener("change",reset);
}
installButtonLens();
})();
