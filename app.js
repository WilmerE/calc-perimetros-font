// app.js
// Calcula perímetros de caracteres en una fuente
// Usa opentype.js (https://github.com/opentypejs/opentype.js)
// por p3l1co 2025 - https://WilmerE.github.io
// JS programado de forma empírica, primero se declaran variables y funciones, luego se usan

let currentFont = null, currentFontName = "—", lastResults=[];

/*
=====================================================================================
============================= BLOQUE DE CARGA DE FUENTE =============================
=====================================================================================
*/
// Lee archivo como ArrayBuffer
function readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

// Carga fuente desde archivo o URL
async function loadFont() {
    const fileInput = document.getElementById('fontFile');
    const urlInput = document.getElementById('fontUrl').value.trim();
    
    try {
        // Prioriza archivo local
        if (fileInput.files && fileInput.files[0]) {
        // leer archivo
        const ab = await readFileAsArrayBuffer(fileInput.files[0]);
        // parsear fuente
        currentFont = opentype.parse(ab);
        // obtener nombre
        currentFontName = currentFont.names.fullName?.en || fileInput.files[0].name;
    } else if (urlInput) {
        // cargar desde URL
        currentFont = await opentype.load(urlInput);
        // obtener nombre
        currentFontName = currentFont.names.fullName?.en || urlInput.split('/').pop();
    } else {
        alert('Sube archivo o URL de fuente.'); return;
    }
    // Habilitar botón calcular y mostrar nombre
    document.getElementById('calcBtn').disabled = false;
    document.getElementById('fontMeta').textContent = `Fuente: ${currentFontName}`;
    } catch (e) {
        alert('Error cargando fuente.');
    }
}

// Cargar fuente al hacer clic
document.getElementById('loadFontBtn').onclick = loadFont;

/*
=====================================================================================
================================= BLOQUE DE CALCULO =================================
=====================================================================================
*/

function dist(ax, ay, bx, by){
    return Math.hypot(bx-ax, by-ay);
}

function quad(p0,p1,p2,t){
    const mt=1-t;
    return [mt*mt*p0[0]+2*mt*t*p1[0]+t*t*p2[0], mt*mt*p0[1]+2*mt*t*p1[1]+t*t*p2[1]];
}
function cubic(p0,p1,p2,p3,t){
    const mt=1-t;
    return [mt**3*p0[0]+3*mt*mt*t*p1[0]+3*mt*t*t*p2[0]+t**3*p3[0], mt**3*p0[1]+3*mt*mt*t*p1[1]+3*mt*t*t*p2[1]+t**3*p3[1]];
}

function measureSubpath(cmds,steps,scaleX,scaleY){
    let len=0;let curr=[0,0],start=[0,0];let started=false;
    for(const cmd of cmds){
        if(cmd.type === 'M'){
            curr = [cmd.x*scaleX,-cmd.y*scaleY];
            start = curr;
            started = true;
        }else if(cmd.type === 'L'){
            const p = [cmd.x*scaleX,-cmd.y*scaleY];
            len += dist(curr[0],curr[1],p[0],p[1]);
            curr = p;
        }else if(cmd.type === 'Q'){
            let prev = curr;
            for(let i = 1; i <= steps; i++){
                const t = i / steps;
                const pt = quad(curr,[cmd.x1*scaleX,-cmd.y1*scaleY],[cmd.x*scaleX,-cmd.y*scaleY],t);
                len += dist(prev[0],prev[1],pt[0],pt[1]);
                prev = pt;
            }
            curr = [cmd.x*scaleX,-cmd.y*scaleY];
        }else if(cmd.type === 'C'){
            let prev = curr;
            for(let i = 1; i <= steps; i++){
                const t = i / steps;
                const pt = cubic(curr,[cmd.x1*scaleX,-cmd.y1*scaleY],[cmd.x2*scaleX,-cmd.y2*scaleY],[cmd.x*scaleX,-cmd.y*scaleY],t);
                len += dist(prev[0],prev[1],pt[0],pt[1]);
                prev = pt;
            }
            curr = [cmd.x*scaleX,-cmd.y*scaleY];
        }else if(cmd.type === 'Z'){
            len += dist(curr[0],curr[1],start[0],start[1]);
        }
  }
  return len;
}

function polygonArea(points){
    let area = 0;
    for(let i = 0; i < points.length; i++){
        const [x1,y1] = points[i], [x2,y2] = points[(i+1)%points.length];
        area += x1*y2 - x2*y1;
    }
    return area / 2;
}

function pointsToCm(points){
    return points * (1/72) * 2.54;
}

function calc(){
    
    if(!currentFont){
        alert('Carga una fuente primero');
        return;
    }

    const text = document.getElementById('textInput').value;
    const dedupe = document.getElementById('dedupe').checked;
    const fontPt = parseFloat(document.getElementById('fontPt').value);
    const scaleX = parseFloat(document.getElementById('scaleX').value) / 100;
    const scaleY = parseFloat(document.getElementById('scaleY').value) / 100;
    const steps = parseInt(document.getElementById('steps').value);
    const map = new Map();
    for (const ch of [...text]) {
        if (ch === ' ' || !ch) continue;
        map.set(ch, (map.get(ch) || 0) + (dedupe ? 1 : 1));
    }

    const tbody = document.querySelector('#resultsTbl tbody');
    tbody.innerHTML = '';
    const svg = document.getElementById('preview');
    svg.innerHTML = '';
    let grandCount = 0, grandCm = 0;
    lastResults = [];

    for (const [ch, count] of map) {
        const glyph = currentFont.charToGlyph(ch);
        const path = glyph.getPath(0, 0, fontPt);

    // dividir en subrutas
    let subs = [];
    let curr = [];
    for (const cmd of path.commands) {
        if (cmd.type === 'M') {
            if (curr.length) subs.push(curr);
            curr = [cmd];
        }
      else curr.push(cmd);
    }
    if(curr.length)subs.push(curr);

    let ex = 0, hq = 0;

    for (const sub of subs) {
        const len = measureSubpath(sub, steps, scaleX, scaleY);
        let pts = [];
        for (const c of sub) {
            if ('x' in c && 'y' in c) pts.push([c.x * scaleX, -c.y * scaleY]);
        }
        if (pts.length >= 3) {
            const a = polygonArea(pts);
            if (a > 0) hq += len;
            else ex += len; // convención: exterior negativo, hueco positivo
        } else {
            ex += len;
        }
    }

    const exCm = pointsToCm(ex), hqCm = pointsToCm(hq), totCm = (exCm + hqCm) * count;
    grandCount += count;
    grandCm += totCm;

    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${ch}</td><td>${count}</td><td>${exCm.toFixed(2)}</td><td>${hqCm.toFixed(2)}</td><td>${totCm.toFixed(2)}</td>`;
    tbody.appendChild(tr);

    lastResults.push({ char: ch, count, ex: exCm, hq: hqCm, total: totCm });
  }

  document.getElementById('grandCount').textContent = `${grandCount} caracteres`;
  document.getElementById('grandCm').textContent = `Total: ${grandCm.toFixed(2)} cm`;
  document.getElementById('copyBtn').disabled = false;
  document.getElementById('csvBtn').disabled = false;
}

// Calcular al hacer clic
document.getElementById('calcBtn').onclick = calc;

/*
=====================================================================================
================================= BLOQUE EXPORTACIÓN ================================
=====================================================================================
*/
document.getElementById('copyBtn').onclick = () => {
    let txt = "";
    for (const r of lastResults) {
        txt += `${r.char} = Exterior: ${r.ex.toFixed(2)} cm, Huecos: ${r.hq.toFixed(2)} cm, Total: ${r.total.toFixed(2)} cm\n`;
    }
    navigator.clipboard.writeText(txt).then(() => alert("Copiado al portapapeles"));
};

document.getElementById('csvBtn').onclick = () => {
    let csv = "Carácter,Cantidad,Exterior (cm),Huecos (cm),Total (cm)\n";
    for (const r of lastResults) {
        csv += `${r.char},${r.count},${r.ex.toFixed(2)},${r.hq.toFixed(2)},${r.total.toFixed(2)}\n`;
    }
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'perimetros.csv';
    a.click();
    URL.revokeObjectURL(url);
};