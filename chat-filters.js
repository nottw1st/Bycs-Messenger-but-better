// Based on nottw1st/Untis-Pro at 9ad2f27 and nottw1st/liquid-glass-navigation.
// Copyright © 2026 Friedrich Kemény, AGPL-3.0.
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
uniform float u_held, u_maxThickness;

vec2 capsuleVector(vec2 centered, vec2 size) {
  vec2 halfLine = (size - min(size.x, size.y)) * .5;
  return centered - clamp(centered, -halfLine, halfLine);
}

void main() {
  vec2 center = u_lens.xy + u_lens.zw * .5;
  vec2 point = v_point * u_size - ${margin}. - center;
  vec2 outward = capsuleVector(point, u_lens.zw);
  float radius = min(u_lens.z, u_lens.w) * .5;
  float distanceToAxis = length(outward);
  float depth = radius - distanceToAxis;
  if (depth < -1.) discard;

  // The curved rim increases the surface angle. Trace one ray through water (n ≈ 1.33).
  vec2 rimDirection = outward / max(distanceToAxis, .001);
  float curvature = smoothstep(0., radius, distanceToAxis);
  float bevel = pow(curvature, 2.8);
  vec3 normal = normalize(vec3(rimDirection * (curvature * .28 + bevel * 2.8), 1.));
  vec3 ray = refract(vec3(0., 0., -1.), normal, .75);
  // Limit the optical path on narrow controls so the rim cannot repeat the label.
  float thickness = min(16. + 10. * u_held, u_maxThickness);
  vec2 samplePoint = center + point / mix(1.035, 1.13, u_held) + ray.xy / -ray.z * thickness;
  float railDistance = length(capsuleVector(samplePoint - u_rail * .5, u_rail)) - u_rail.y * .5;
  float insideRail = 1. - smoothstep(-.8, .7, railDistance);
  float railEdge = exp(-abs(railDistance + .8) * 1.12);
  float material = mix(u_tones.y, u_tones.x, insideRail);
  material = mix(material, mix(.23, .86, step(.5, u_tones.x)), railEdge * .23);
  vec2 uv = samplePoint / u_rail;
  float insideTexture = step(0., uv.x) * step(0., uv.y) * step(uv.x, 1.) * step(uv.y, 1.);
  vec4 label = texture2D(u_labels, uv);
  float ink = label.a * insideTexture * u_held;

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
  // Preserve the original colours of emoji in a refracted label.
  float chroma = max(label.r,max(label.g,label.b)) - min(label.r,min(label.g,label.b));
  gl_FragColor = vec4(mix(vec3(material), label.rgb, ink * smoothstep(.02,.08,chroma)), alpha);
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
// Measure and paint exactly the same elements that paintOptics masks.
function measureLabels(rail, elements) {
    const origin = rail.getBoundingClientRect();
    const labels = [];
    for (const label of elements) {
        const rect = label.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const box = {left:rect.left-origin.left-rail.clientLeft,top:rect.top-origin.top-rail.clientTop,
            width:rect.width,height:rect.height};
        if (label instanceof SVGSVGElement) {
            labels.push({label,box});
            continue;
        }
        // Keep wrapped text, photos and mixed layout in the native layer.
        const range = document.createRange();
        range.selectNodeContents(label);
        const lines = range.getClientRects();
        if (lines.length !== 1 || lines[0].width > rect.width+1) continue;
        labels.push({label,box,x:box.left+lines[0].left-rect.left+lines[0].width/2});
    }
    return labels;
}
function drawLabels(context, labels) {
    for (const {label,box,x} of labels) {
        if (!(label instanceof SVGSVGElement)) {
            const font = getComputedStyle(label);
            context.save();
            context.font = font.fontWeight+" "+font.fontSize+" "+font.fontFamily;
            if (font.letterSpacing !== "normal") context.letterSpacing = font.letterSpacing;
            const metrics = context.measureText(label.textContent);
            const baseline = (metrics.fontBoundingBoxAscent-metrics.fontBoundingBoxDescent)/2 || parseFloat(font.fontSize)*.28;
            context.textAlign = "center";
            context.fillText(label.textContent,x,box.top+box.height/2+baseline);
            context.restore();
            continue;
        }
        const view = label.viewBox.baseVal;
        if (!view.width || !view.height) continue;
        context.save();
        context.translate(box.left,box.top);
        context.scale(box.width/view.width,box.height/view.height);
        context.translate(-view.x,-view.y);
        context.lineWidth = Number(label.getAttribute("stroke-width")) || 1.7;
        context.lineCap = context.lineJoin = "round";
        for (const shape of label.querySelectorAll("path,circle,rect")) {
            context.save();
            const transforms = shape.transform.baseVal;
            for (let i=0;i<transforms.numberOfItems;i++) {
                const {a,b,c,d,e,f} = transforms.getItem(i).matrix;
                context.transform(a,b,c,d,e,f);
            }
            if (shape.tagName === "path") context.stroke(new Path2D(shape.getAttribute("d") ?? ""));
            else {
                context.beginPath();
                if (shape.tagName === "circle") {
                    context.arc(shape.cx.baseVal.value,shape.cy.baseVal.value,shape.r.baseVal.value,0,2*Math.PI);
                } else {
                    const values = [shape.x,shape.y,shape.width,shape.height].map(v=>v.baseVal.value);
                    if (context.roundRect) context.roundRect(...values,shape.rx.baseVal.value);
                    else context.rect(...values);
                }
                context.stroke();
            }
            context.restore();
        }
        context.restore();
    }
}
function createWaterLens(canvas,renderCanvas) {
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
    const thickness = gl.getUniformLocation(program, 'u_maxThickness');
    return {
        sync (rail, entries) {
            const width = rail.clientWidth;
            const height = rail.clientHeight;
            if (!width || !height) return;
            const density = Math.min(3072 / Math.max(width+margin*2,height+margin*2),3, Math.max(2, (window.devicePixelRatio || 1) * 1.5));
            const labelDensity = Math.min(4, gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(width, height));
            const outputWidth = width + margin * 2;
            const outputHeight = height + margin * 2;
            labels.width = entries.length ? Math.ceil(width * labelDensity) : 1;
            labels.height = entries.length ? Math.ceil(height * labelDensity) : 1;
            context.setTransform(labels.width / width, 0, 0, labels.height / height, 0, 0);
            drawLabels(context, entries);
            renderCanvas.width = canvas.width = Math.ceil(outputWidth * density);
            renderCanvas.height = canvas.height = Math.ceil(outputHeight * density);
            surface.globalCompositeOperation = 'copy';
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, labels);
            gl.uniform2f(size, outputWidth, outputHeight);
            gl.uniform2f(railSize, width, height);
            gl.uniform1f(thickness,(rail.classList.contains("chat-filters") ? width : Math.min(width,height))*.21);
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
    if (canvas) {
        const clipX = left + margin;
        const clipY = y + margin;
        canvas.style.clipPath = `inset(${clipY}px calc(100% - ${clipX + width}px) calc(100% - ${clipY + h}px) ${clipX}px round ${Math.min(width,h) / 2}px)`;
    }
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
    labelBoxes = measureLabels(rail,rail.querySelectorAll("button > :is(span,svg)"));
    optics?.sync(rail,labelBoxes);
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

// The gear and all other buttons share one spring, one interactive renderer
// and one renderer for cached resting poses. Only the active label texture
// contains text. Resting poses of equal size are identical across conversations.
function installButtonLenses() {
    const selector = "button:not(.chat-filters button),.account-actions a";
    const labels = ":scope > :is(svg,.water-label,strong,small,span:not(.avatar,.summary,.count,.highlight-count)),:scope > .summary > :is(strong,small)";
    const resting = document.createElement("canvas");
    const moving = document.createElement("canvas");
    const restGL = document.createElement("canvas");
    const motionGL = document.createElement("canvas");
    const cache = new Map();
    const visible = new Set();
    const faces = new WeakMap();
    let idleLens, activeLens, host, pointer, entries, width, height, returning;
    const restPose = (w,h) => [0,0,w,h,45,0];

    // Crop the 48px overscan when copying to the button. The expanded shader
    // surface must never enlarge a scrolling list or a modal's hit area.
    function copyPose(source,face,w,h,[x,y,pw,ph]) {
        const sx = source.width/(w+2*margin), sy = source.height/(h+2*margin);
        const context = face.getContext("2d");
        context.globalCompositeOperation = "copy";
        context.drawImage(source,(margin+x)*sx,(margin+y)*sy,pw*sx,ph*sy,0,0,face.width,face.height);
    }
    function drawRest(button) {
        const face = faces.get(button);
        if (!face || button === host || !glass || !button.isConnected) return;
        const w = button.clientWidth, h = button.clientHeight;
        if (!w || !h) return;
        face.removeAttribute("style");
        button.toggleAttribute("data-optics",Boolean(idleLens));
        if (!idleLens) {
            face.width = face.height = 1;
            return;
        }
        const key = w+"x"+h;
        let image = cache.get(key);
        if (!image) {
            const pose = restPose(w,h);
            idleLens.sync(button,[]);
            idleLens.paint(pose,false);
            image = document.createElement("canvas");
            image.width = Math.ceil(w*resting.width/(w+2*margin));
            image.height = Math.ceil(h*resting.height/(h+2*margin));
            copyPose(resting,image,w,h,pose);
            if (cache.size >= 64) cache.delete(cache.keys().next().value);
            cache.set(key,image);
        }
        face.width = image.width;
        face.height = image.height;
        face.getContext("2d").drawImage(image,0,0);
    }
    const resize = new ResizeObserver(changes => {
        for (const {target} of changes) {
            if (target === host && (target.clientWidth !== width || target.clientHeight !== height)) reset();
            if (visible.has(target)) drawRest(target);
        }
    });
    const visibility = new IntersectionObserver(changes => {
        for (const {target,isIntersecting} of changes) {
            if (isIntersecting && target.isConnected) {
                visible.add(target);
                resize.observe(target);
            } else {
                visible.delete(target);
                resize.unobserve(target);
                if (host === target) reset();
            }
        }
    });
    function mount(button) {
        if (!button.isConnected || !button.matches(selector)) return;
        const previous = faces.get(button);
        if (previous?.parentElement === button) return;
        if (host === button) reset();
        // Direct text needs a measurable, maskable element, just like a rail label.
        for (const child of [...button.childNodes]) {
            if (child.nodeType !== Node.TEXT_NODE || !child.data.trim()) continue;
            const label = document.createElement("span");
            label.className = "water-label";
            child.replaceWith(label);
            label.append(child);
        }
        const face = button.querySelector(":scope > .button-water") || document.createElement("canvas");
        face.className = "button-water filter-thumb";
        face.setAttribute("aria-hidden","true");
        face.width = face.height = 1;
        face.removeAttribute("style");
        if (!face.parentElement) button.append(face);
        faces.set(button,face);
        button.toggleAttribute("data-lens",true);
        button.removeAttribute("data-water");
        button.removeAttribute("data-refracting");
        visibility.observe(button);
        if (visible.has(button)) drawRest(button);
    }
    function unmount(button) {
        if (button.isConnected) return;
        if (host === button) reset();
        visibility.unobserve(button);
        resize.unobserve(button);
        visible.delete(button);
        faces.delete(button);
    }
    function visit(node,fn) {
        if (!(node instanceof Element)) return;
        if (node.matches(selector)) fn(node);
        node.querySelectorAll(selector).forEach(fn);
    }
    // Sync, account settings and message actions replace controls dynamically.
    new MutationObserver(records => {
        for (const record of records) {
            for (const removed of record.removedNodes) visit(removed,unmount);
            for (const added of record.addedNodes) visit(added,mount);
            if (faces.has(record.target)) mount(record.target);
        }
    }).observe(document.body,{childList:true,subtree:true});

    function reset() {
        motion.stop();
        const previous = host;
        pointer = host = entries = null;
        if (!previous) return;
        previous.removeAttribute("data-refracting");
        previous.removeAttribute("data-water");
        drawRest(previous);
    }
    const motion = createLensSpring(pose => {
        if (!host) return;
        const face = faces.get(host);
        if (!host.isConnected || !face || (returning && pose[0] === 0 && pose[1] === 0 &&
            pose[2] === width && pose[3] === height)) return reset();
        drawSurface(null,face,pose);
        paintOptics(pose,Boolean(pointer && idleLens),host,activeLens,entries);
        if (activeLens && idleLens) copyPose(moving,face,width,height,pose);
    });
    function syncLabels() {
        host.querySelectorAll(".lens-ink").forEach(el => el.classList.remove("lens-ink"));
        entries = measureLabels(host,host.querySelectorAll(labels));
        for (const {label} of entries) label.classList.add("lens-ink");
        activeLens?.sync(host,entries);
    }
    function activate(target) {
        if (!glass || reduceMotion.matches || !(target instanceof Element)) return false;
        const button = target.closest(selector);
        if (!button || button.matches(":disabled,[aria-disabled=true]")) return false;
        returning = false;
        if (host === button) return true;
        reset();
        mount(button);
        width = button.clientWidth;
        height = button.clientHeight;
        if (!width || !height) return false;
        drawRest(button);
        host = button;
        syncLabels();
        host.dataset.water = "hover";
        motion.move(restPose(width,height),true);
        return true;
    }
    function pull(dx,dy) {
        const x = resistLensPull(dx,13);
        const y = resistLensPull(dy,13);
        const w = width+8+Math.abs(x)*.65;
        const h = height+8+Math.abs(y)*.65;
        motion.move([x+(width-w)/2,y+(height-h)/2,w,h,45+x*2,4+y]);
    }
    function release() {
        if (!host || returning) return;
        pointer = null;
        returning = true;
        host.removeAttribute("data-refracting");
        host.dataset.water = "return";
        motion.move(restPose(width,height));
    }
    function hover(e) {
        if (pointer || e.buttons || e.pointerType !== "mouse" || !activate(e.target)) return;
        const box = host.getBoundingClientRect();
        const x = (e.clientX-box.left)/box.width, y = (e.clientY-box.top)/box.height;
        motion.move([-5+(x-.5)*8,-5+(y-.5)*8,width+10,height+10,12+x*76,-5+y*18]);
    }
    function press(e) {
        const previous = host;
        if (!activate(e.target)) return;
        if (previous === host) syncLabels();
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
    function configureButtons() {
        reset();
        cache.clear();
        if (glass) {
            idleLens ??= createWaterLens(resting,restGL);
            activeLens ??= createWaterLens(moving,motionGL);
        }
        for (const button of visible) drawRest(button);
    }
    for (const gl of [restGL,motionGL]) {
        gl.addEventListener("webglcontextlost",e => {
            e.preventDefault();
            if (gl === restGL) idleLens = undefined;
            else activeLens = undefined;
            reset();
            for (const button of visible) drawRest(button);
        });
        gl.addEventListener("webglcontextrestored",configureButtons);
    }
    window.addEventListener("blur",reset);
    window.addEventListener("bycs-preferences",configureButtons);
    flat.addEventListener("change",configureButtons);
    reduceMotion.addEventListener("change",reset);
    visit(document.body,mount);
    configureButtons();
}
installButtonLenses();
})();
