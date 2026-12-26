// 1. SETTINGS

const ASCII = ".:-=+*x%#@";
const DENSITY = 170;

const video = document.getElementById("video");
const canvas = document.getElementById("dotCanvas");

const gl = canvas.getContext("webgl2", {
    alpha: false
});

function fail(msg) {
    document.body.style.color = "white";
    document.body.textContent = msg;
    throw new Error(msg);
}

if (!gl) fail("WebGL 2 unavailable");


// 2. CREATE ASCII TEXTURE

const letters = [...ASCII];

const atlas = document.createElement("canvas");

atlas.width = letters.length * 48;
atlas.height = 48;

const ctx = atlas.getContext("2d");

ctx.fillStyle = "white";
ctx.font = "bold 49px Arial, sans-serif";
ctx.textAlign = "center";

letters.forEach((ch, i) => {

    const m = ctx.measureText(ch);

    const y = 24 + (
        m.actualBoundingBoxAscent -
        m.actualBoundingBoxDescent
    ) / 2;

    ctx.fillText(
        ch,
        i * 48 + 24,
        y,
        42
    );
});


// 3. ASCII VERTEX SHADER

const vertex = `#version 300 es

precision highp float;

uniform sampler2D movie;

uniform vec2 screenSize;
uniform vec2 area;
uniform vec2 grid;

uniform vec3 pointer;

uniform float t;
uniform float n;

out vec2 uv;
out vec3 color;
out float tone;


// Stable random generator

float rand(float x) {

    vec3 p = fract(
        vec3(x) * vec3(.1031, .1030, .0973)
    );

    p += dot(p, p.yzx + 33.33);

    return fract((p.x + p.y) * p.z);
}


void main() {

    float id = float(gl_InstanceID);

    float row = floor(id / grid.x);

    float col = mod(id, grid.x);

    float seed = rand(id + 17.0);


    // ASCII grid

    vec2 cell = area / grid;

    vec2 st = (
        vec2(col, row) + .5
    ) / grid;

    vec2 target =
        (screenSize - area) * .5 +
        st * area;


    // Multi-sample video colours

    vec2 h = .24 * cell / area;

    vec2 b = vec2(h.x, -h.y);

    vec3 rgb = .25 * (

        textureLod(
            movie,
            st + h,
            0.0
        ).rgb +

        textureLod(
            movie,
            st - h,
            0.0
        ).rgb +

        textureLod(
            movie,
            st + b,
            0.0
        ).rgb +

        textureLod(
            movie,
            st - b,
            0.0
        ).rgb
    );


    // Calculate luminance

    float light = dot(
        rgb,
        vec3(.299, .587, .114)
    );


    // Adaptive contrast

    tone = smoothstep(
        .015,
        .83,
        light
    );


    // Select ASCII character by brightness

    float glyph = floor(
        sqrt(tone) * (n - 1.0) + .5
    );


    // Original video colour enhancement
    // for colour use "rgb * mix" else use "vec3(light) * mix"
    color = min(
        vec3(1.0),
        vec3(light) * mix(  
            2.4,
            1.15,
            tone
        )
    );


    // Deep shadows

    color *= smoothstep(
        .025,
        .15,
        light
    );


    // Smooth initial appearance

    color *= smoothstep(
        0.0,
        .28,
        t
    );


    // Opening animation

    float delay =
        .42 * seed + .18 * st.x;

    float k = smoothstep(
        delay,
        delay + 1.35,
        t
    );

    vec2 start = vec2(
        rand(id + 81.0),
        rand(id + 113.0)
    ) * screenSize;

    vec2 pos = mix(
        start,
        target,
        k
    );


    // Touch interaction

    float radius = min(
        95.0,
        min(area.x, area.y) * .28
    );

    float touch = pointer.z * (

        1.0 - smoothstep(
            .15 * radius,
            radius,
            distance(target, pointer.xy)
        )
    );


    // Local character shuffle

    float tick = floor(
        t * 12.0 + seed
    );

    if (k < .92) {

        glyph = floor(
            n * rand(
                id + tick * 43.0
            )
        );

    } else if (
        touch > .06 + .6 * seed
    ) {

        glyph = mod(
            glyph + 1.0 +
            floor(
                rand(id + tick * 71.0)
                * (n - 1.0)
            ),
            n
        );
    }


    // ASCII texture coordinates

    vec2 corner = vec2(
        gl_VertexID % 2,
        gl_VertexID / 2
    );

    uv = vec2(
        (glyph + corner.x) / n,
        corner.y
    );


    // Adaptive character size

    float size = mix(
        .92,
        1.10,
        sqrt(tone)
    );

    vec2 q = (
        corner - .5
    ) * cell * size;


    // Final position

    vec2 clip =
        (pos + q) / screenSize
        * 2.0 - 1.0;

    gl_Position = vec4(
        clip.x,
        -clip.y,
        0.0,
        1.0
    );
}
`;


// 4. ASCII FRAGMENT SHADER

const fragment = `#version 300 es

precision highp float;

uniform sampler2D fontMap;

in vec2 uv;
in vec3 color;
in float tone;

out vec4 pixel;


void main() {

    float ink = texture(
        fontMap,
        uv
    ).a;


    // Adaptive character thickness

    float alpha = smoothstep(
        .20 - .19 * tone,
        .73 - .31 * tone,
        ink
    );


    // Clean rendering without glow

    pixel = vec4(
        color,
        alpha
    );
}
`;


// 5. WEBGL SETUP

const program = gl.createProgram();

function attach(type, source) {

    const s = gl.createShader(type);

    gl.shaderSource(s, source);

    gl.compileShader(s);

    if (!gl.getShaderParameter(
        s,
        gl.COMPILE_STATUS
    )) {

        fail(gl.getShaderInfoLog(s));
    }

    gl.attachShader(program, s);
}

attach(gl.VERTEX_SHADER, vertex);

attach(gl.FRAGMENT_SHADER, fragment);

gl.linkProgram(program);

if (!gl.getProgramParameter(
    program,
    gl.LINK_STATUS
)) {

    fail(gl.getProgramInfoLog(program));
}

gl.useProgram(program);

gl.enable(gl.BLEND);

gl.blendFunc(
    gl.SRC_ALPHA,
    gl.ONE_MINUS_SRC_ALPHA
);

const U = name =>
    gl.getUniformLocation(program, name);

const clock = U("t");

const pointer = U("pointer");

const tex = gl.TEXTURE_2D;

gl.uniform1f(U("n"), letters.length);

gl.uniform1i(U("fontMap"), 1);

gl.uniform1i(U("movie"), 0);


// 6. ASCII FONT TEXTURE

gl.activeTexture(gl.TEXTURE1);

gl.bindTexture(
    tex,
    gl.createTexture()
);

gl.texImage2D(
    tex,
    0,
    gl.RGBA,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    atlas
);

gl.generateMipmap(tex);

gl.texParameteri(
    tex,
    gl.TEXTURE_MAX_LEVEL,
    3
);

gl.texParameteri(
    tex,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR_MIPMAP_LINEAR
);


// 7. VIDEO TEXTURE

gl.activeTexture(gl.TEXTURE0);

gl.bindTexture(
    tex,
    gl.createTexture()
);

gl.texParameteri(
    tex,
    gl.TEXTURE_MIN_FILTER,
    gl.LINEAR
);


// 8. RESPONSIVE LAYOUT

let count = 0;

function resize() {

    const w = canvas.clientWidth;
    const h = canvas.clientHeight;

    if (!w || !h || !video.videoWidth) {
        return;
    }

    const dpr = Math.min(
        devicePixelRatio,
        2
    );

    canvas.width = Math.round(w * dpr);

    canvas.height = Math.round(h * dpr);

    gl.viewport(
        0,
        0,
        canvas.width,
        canvas.height
    );

    const scale = Math.min(
        w / video.videoWidth,
        h / video.videoHeight
    );

    const width =
        video.videoWidth * scale;

    const height =
        video.videoHeight * scale;


    // ASCII character density

    const pitch = Math.max(
        8 / dpr,
        Math.max(width, height) / DENSITY
    );

    const cols = Math.max(
        1,
        Math.round(width / pitch)
    );

    const rows = Math.max(
        1,
        Math.round(height / pitch)
    );

    gl.uniform2f(
        U("screenSize"),
        w,
        h
    );

    gl.uniform2f(
        U("area"),
        width,
        height
    );

    gl.uniform2f(
        U("grid"),
        cols,
        rows
    );

    count = cols * rows;
}


// 9. PARTICLE DISSOLVE + BRUSH REVEAL

let finger = null;
let x = 0;
let y = 0;
let power = 0;
let until = 0;


// Customization

const BRUSH = 90;
const FADE = 650;


// Original video reveal layer

const layer = document.createElement("canvas");

layer.style.cssText = `
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 5;
`;

document.body.appendChild(layer);

const out = layer.getContext("2d");


// Particle mask

const mask = document.createElement("canvas");

const ink = mask.getContext("2d");

let held = null;
let lastPoint = null;
let frame = 0;

let cols;
let rows;
let width;
let height;

let pixels;
let marks;
let seeds;


// Match the original ASCII grid

function setupBrush() {

    const grid = gl.getUniform(
        program,
        U("grid")
    );

    if (!grid[0] || !grid[1]) return false;

    const scale = Math.min(
        canvas.clientWidth / video.videoWidth,
        canvas.clientHeight / video.videoHeight
    );

    width = video.videoWidth * scale;

    height = video.videoHeight * scale;

    const dpr =
        canvas.width / canvas.clientWidth;

    layer.style.width = width + "px";

    layer.style.height = height + "px";

    layer.width = Math.round(width * dpr);

    layer.height = Math.round(height * dpr);

    cols = mask.width = grid[0];

    rows = mask.height = grid[1];

    pixels = ink.createImageData(cols, rows);

    marks = new Float32Array(cols * rows);

    seeds = Float32Array.from(
        marks,
        () => Math.random()
    );

    return true;
}


// Organic irregular brush

function stamp(px, py, now) {

    const r = BRUSH;

    const dx = width / cols;
    const dy = height / rows;

    const reach = r * 1.5;

    const left = Math.max(
        0,
        Math.floor((px - reach) / dx)
    );

    const top = Math.max(
        0,
        Math.floor((py - reach) / dy)
    );

    const right = Math.min(
        cols,
        Math.ceil((px + reach) / dx)
    );

    const bottom = Math.min(
        rows,
        Math.ceil((py + reach) / dy)
    );


    for (let j = top; j < bottom; j++) {

        for (let i = left; i < right; i++) {

            const id = j * cols + i;

            const a = (i + .5) * dx - px;

            const b = (j + .5) * dy - py;


            // Natural uneven edges

            const noise =
                .15 * Math.sin(
                    i * .53 + j * .31
                ) +
                .12 * Math.cos(
                    j * .68 - i * .24
                );

            const edge =
                .57 + seeds[id] * .64 + noise;


            // Individual particle lifetime

            if (Math.hypot(a, b) < r * edge) {

                marks[id] = now + FADE * (
                    .65 + .35 * seeds[id]
                );
            }
        }
    }
}


// Continuous brush movement

function paint(e) {

    if (e.pointerId !== held) return;

    const rect = layer.getBoundingClientRect();

    const px = e.clientX - rect.left;

    const py = e.clientY - rect.top;

    const from = lastPoint || {
        x: px,
        y: py
    };

    const distance = Math.hypot(
        px - from.x,
        py - from.y
    );

    const steps = Math.max(
        1,
        Math.ceil(distance / 8)
    );

    const now = performance.now();


    // Fill gaps during fast movement

    for (let i = 1; i <= steps; i++) {

        stamp(
            from.x + (px - from.x) * i / steps,
            from.y + (py - from.y) * i / steps,
            now
        );
    }

    lastPoint = {
        x: px,
        y: py
    };

    if (!frame) {

        frame = requestAnimationFrame(
            drawBrush
        );
    }
}


// Smooth particle dissolve

function drawBrush(now) {

    frame = 0;

    if (held !== null && lastPoint) {

        stamp(
            lastPoint.x,
            lastPoint.y,
            now
        );
    }

    let visible = false;

    for (let i = 0; i < marks.length; i++) {

        const p = Math.min(
            1,
            Math.max(
                0,
                (marks[i] - now) / (FADE * .45)
            )
        );


        // Smooth recovery curve

        const target = p * p * (3 - 2 * p);

        const k = i * 4 + 3;

        const alpha = Math.min(
            target * 255,
            pixels.data[k] + 45
        );

        pixels.data[k] = alpha;

        if (alpha > 0) visible = true;
    }

    const w = layer.width;
    const h = layer.height;

    out.clearRect(0, 0, w, h);


    // Reveal original moving video

    if (visible && video.readyState >= 2) {

        ink.putImageData(pixels, 0, 0);

        out.imageSmoothingEnabled = true;

        out.drawImage(
            video,
            0,
            0,
            w,
            h
        );

        out.globalCompositeOperation =
            "destination-in";

        out.imageSmoothingEnabled = false;

        out.drawImage(
            mask,
            0,
            0,
            w,
            h
        );

        out.globalCompositeOperation =
            "source-over";
    }


    // Continue until every particle returns

    if (visible || held !== null) {

        frame = requestAnimationFrame(
            drawBrush
        );
    }
}


// Mouse and smartphone interaction

canvas.onpointerdown = e => {

    if (held !== null || e.button !== 0) {
        return;
    }

    if (!frame && !setupBrush()) {
        return;
    }

    held = e.pointerId;

    canvas.setPointerCapture(held);

    paint(e);
};

canvas.onpointermove = paint;


// Release brush

function release(e) {

    if (e.pointerId !== held) return;

    held = null;

    lastPoint = null;
}

canvas.onpointerup = release;

canvas.onpointercancel = release;

canvas.onlostpointercapture = release;


// Reset on screen resize

function resetBrush() {

    held = null;

    lastPoint = null;

    cancelAnimationFrame(frame);

    frame = 0;

    layer.width = 0;
}

window.addEventListener("resize", resetBrush);

window.addEventListener("blur", resetBrush);


// 10. ORIGINAL VIDEO AUDIO

const button = document.createElement("button");

button.style.cssText = `
    position: fixed;
    right: 16px;
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    z-index: 10;

    background: #111c;
    color: white;

    padding: 10px 16px;
    border: 1px solid #ffffff45;
    border-radius: 24px;

    cursor: pointer;
`;

button.hidden = true;

document.body.appendChild(button);


async function playVideo() {

    for (const muted of [false, true]) {

        video.muted = muted;

        try {

            await video.play();

            break;

        } catch (e) {

            if (e.name !== "NotAllowedError") {

                fail("Cannot play video.mp4");
            }
        }
    }

    button.hidden = false;

    button.textContent = video.paused
        ? "Play with sound"
        : video.muted
        ? "Unmute"
        : "Mute";
}


button.onclick = () => {

    if (video.paused || video.muted) {

        return playVideo();
    }

    video.muted = true;

    button.textContent = "Unmute";
};


// 11. VIDEO FRAME MANAGEMENT

let begin;
let previous;

let last = -1;

let dirty = true;


function nextFrame() {

    dirty = true;

    video.requestVideoFrameCallback(
        nextFrame
    );
}


// 12. MAIN ANIMATION LOOP

function render(now) {

    const dt = (now - previous) / 1000;

    previous = now;


    // Smooth interaction recovery

    const active =
        finger !== null || now < until;

    power += (
        Number(active) - power
    ) * (
        1 - Math.exp(-15 * dt)
    );


    // Refresh video texture

    const changed = Math.abs(
        video.currentTime - last
    );

    if (
        video.readyState >= 2 &&
        (
            dirty ||
            changed > (
                video.requestVideoFrameCallback
                ? .08
                : 0
            )
        )
    ) {

        gl.texImage2D(
            tex,
            0,
            gl.RGBA,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            video
        );

        last = video.currentTime;

        dirty = false;
    }


    // Update shader timing

    gl.uniform1f(
        clock,
        (now - begin) / 1000
    );

    gl.uniform3f(
        pointer,
        x,
        y,
        power
    );

    gl.clear(gl.COLOR_BUFFER_BIT);


    // Draw ASCII characters

    gl.drawArraysInstanced(
        gl.TRIANGLE_STRIP,
        0,
        4,
        count
    );

    requestAnimationFrame(render);
}


// 13. SYNCHRONIZED PLAYBACK

video.loop = true;

video.playsInline = true;

video.onerror = () => {

    fail("Cannot load video.mp4");
};


video.addEventListener("playing", () => {

    resize();

    window.addEventListener(
        "resize",
        resize
    );

    if (video.requestVideoFrameCallback) {

        video.requestVideoFrameCallback(
            nextFrame
        );
    }

    requestAnimationFrame(now => {

        begin = previous = now;

        render(now);
    });

}, { once: true });


// 14. START VIDEO

if (video.error) {

    video.onerror();

} else {

    playVideo();
}