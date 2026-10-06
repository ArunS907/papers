/* Academic identity is independent of personal categories. Registry checked against
 * https://api.openalex.org/fields?per_page=100 on 2026-10-05 (all 26 fields).
 * Icons reuse the existing Tabler webfont; no runtime taxonomy or image requests. */
const AcademicVisuals = (() => {
  const fields = new Map([
    [11, 'plant'], [12, 'books'], [13, 'dna'], [14, 'briefcase'],
    [15, 'flask-2'], [16, 'flask'], [17, 'code'], [18, 'git-branch'],
    [19, 'world'], [20, 'chart-line'], [21, 'bolt'], [22, 'settings'],
    [23, 'leaf'], [24, 'microscope'], [25, 'cube'], [26, 'math'],
    [27, 'stethoscope'], [28, 'brain'], [29, 'heart'], [30, 'pill'],
    [31, 'atom'], [32, 'mood-smile'], [33, 'users'], [34, 'paw'],
    [35, 'dental'], [36, 'medical-cross']
  ]);
  const domains = new Map([[1, 'life'], [2, 'social'], [3, 'physical'], [4, 'health']]);
  // Each canonical field selects a composition, never a personal category or keyword.
  const families = new Map([
    [11, 'botanical'], [12, 'manuscript'], [13, 'cellular'], [14, 'business'],
    [15, 'apparatus'], [16, 'molecular'], [17, 'network'], [18, 'decision'],
    [19, 'geological'], [20, 'statistical'], [21, 'energy'], [22, 'structural'],
    [23, 'ecology'], [24, 'microbial'], [25, 'crystalline'], [26, 'geometry'],
    [27, 'anatomical'], [28, 'neuronal'], [29, 'care'], [30, 'pharmaceutical'],
    [31, 'orbital'], [32, 'cognitive'], [33, 'community'], [34, 'veterinary'],
    [35, 'dental'], [36, 'clinical']
  ]);
  const motifs = ['lines', 'dots', 'grid', 'rings'];
  function hash(value) {
    let result = 2166136261;
    for (const char of String(value)) result = Math.imul(result ^ char.charCodeAt(0), 16777619);
    return result >>> 0;
  }
  function classification(paper) {
    const source = paper.academicClassification;
    if (!source || typeof source !== 'object') return null;
    const result = {};
    for (const key of ['domain', 'field', 'subfield', 'primaryTopic']) {
      const node = source[key];
      if (node && typeof node.id === 'string' && typeof node.name === 'string' && node.id && node.name) {
        result[key] = { id: node.id, name: node.name };
      }
    }
    return Object.keys(result).length ? result : null;
  }
  function canonicalNumber(node, kind) {
    const match = node?.id.match(new RegExp(`^https://openalex\\.org/${kind}/(\\d+)$`));
    return match ? Number(match[1]) : 0;
  }
  function getAcademicVisual(paper) {
    const academic = classification(paper);
    const seed = hash(paper.paperId || paper.id || paper._id || paper.doi || paper.title || 'paper');
    return {
      domainKey: domains.get(canonicalNumber(academic?.domain, 'domains')) || 'generic',
      fieldKey: academic?.field?.id || '',
      fieldName: academic?.field?.name || '',
      subfieldName: academic?.subfield?.name || '',
      icon: `ti-${fields.get(canonicalNumber(academic?.field, 'fields')) || 'file-text'}`,
      family: families.get(canonicalNumber(academic?.field, 'fields')) || 'scholarly',
      motif: motifs[hash(academic?.subfield?.id || 'unclassified') % motifs.length],
      seed, variant: seed % 4
    };
  }
  // SVG attributes below are exclusively local geometry, controlled classes and
  // bounded numeric seed variants. No metadata is interpolated into SVG or HTML.
  function renderArtwork(paper) {
    const visual = getAcademicVisual(paper);
    const svgNode = (tag, attributes = {}, parent) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
      if (parent) parent.appendChild(node);
      return node;
    };
    const svg = svgNode('svg', { viewBox: '0 0 440 440', preserveAspectRatio: 'xMaxYMid slice',
      class: 'academic-illustration', 'aria-hidden': 'true', focusable: 'false', 'data-family': visual.family });
    const art = svgNode('g', { transform: `translate(${visual.variant * 3 - 4} ${visual.variant * 2}) rotate(${visual.variant - 1.5} 350 300)` }, svg);
    const path = (d, cls = 'art-line', parent = art) => svgNode('path', { d, class: cls }, parent);
    const circle = (cx, cy, r, cls = 'art-sage', parent = art) => svgNode('circle', { cx, cy, r, class: cls }, parent);
    const ellipse = (cx, cy, rx, ry, cls = 'art-line', parent = art) => svgNode('ellipse', { cx, cy, rx, ry, class: cls }, parent);
    const line = (x1, y1, x2, y2, parent = art) => svgNode('line', { x1, y1, x2, y2, class: 'art-line' }, parent);
    const rect = (x, y, width, height, cls = 'art-sage', parent = art, rx = 0) => svgNode('rect', {x,y,width,height,rx,class:cls}, parent);
    const leaf = (x, y, rotation, size = 1) => {
      const g = svgNode('g', {transform:`translate(${x} ${y}) rotate(${rotation}) scale(${size})`}, art);
      path('M0 0 C-42 -12 -52 -56 -26 -82 C9 -63 23 -30 0 0Z', 'art-sage', g);
      path('M0 0 Q-21 -38 -26 -76 M-12 -27 L-33 -37 M-19 -48 L-9 -61', 'art-vein', g);
    };
    const botanical = () => {
      path('M394 469 C369 391 283 371 302 292 C314 232 375 182 374 98', 'art-stem');
      [[374,110,42,.8],[330,228,10,.65],[307,294,-36,.9],[327,364,-50,.85],[378,415,55,.9],[369,418,-85,.75]].forEach(a => leaf(...a));
      path('M313 301 Q361 285 399 244 M330 369 Q287 354 265 317', 'art-line');
      leaf(399,244,75,.7); leaf(265,317,-35,.55);
    };
    const cell = (cx, cy, radius) => {
      circle(cx, cy, radius, 'art-wash'); circle(cx, cy, radius * .89, 'art-cell');
      circle(cx + radius * .14, cy + radius * .08, radius * .32, 'art-dark');
      circle(cx + radius * .22, cy, radius * .13, 'art-sage');
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4 + visual.variant * .3;
        const distance = radius * (.5 + (i % 3) * .12);
        ellipse(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, radius * .09, radius * .14, 'art-organelle');
      }
    };
    const graph = (tree = false) => {
      const points = tree ? [[345,120,18],[300,203,14],[403,204,14],[261,290,9],[327,298,10],[380,289,9],[435,298,11]] :
        [[349,150,28],[376,66,16],[279,94,15],[438,91,9],[427,212,14],[306,248,15],[388,285,12],[332,326,8],[432,343,5]];
      const edges = tree ? [[0,1],[0,2],[1,3],[1,4],[2,5],[2,6]] : [[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[4,6],[5,6],[6,7],[6,8]];
      edges.forEach(([a,b])=>line(points[a][0],points[a][1],points[b][0],points[b][1]));
      points.forEach(([x,y,r],i)=>circle(x,y,r,i%3===0?'art-dark':i%3===1?'art-sage':'art-wash'));
    };
    const chart = (business = false) => {
      const grid = svgNode('g', { opacity: .22 }, art);
      for (let i=0;i<6;i++) { line(238+i*35,92,238+i*35,425,grid); line(232,145+i*48,450,145+i*48,grid); }
      for (let i=0;i<7;i++) rect(248+i*28,402-i*(business?28:25),19,38+i*(business?28:25),i%2?'art-sage':'art-wash');
      path(business?'M237 393 Q290 361 323 322 T442 194':'M231 388 C291 382 300 329 338 282 S406 284 456 339','art-stem');
      (business?[[245,387],[324,322],[414,225]]:[[231,388],[307,338],[361,275]]).forEach(([x,y])=>circle(x,y,5,'art-dark'));
    };
    const molecule = () => {
      const pts=[[309,204],[357,176],[404,204],[404,260],[357,288],[309,260]];
      pts.forEach(([x,y],i)=>{const next=pts[(i+1)%6];line(x,y,next[0],next[1]);circle(x,y,i%2?8:12,i%2?'art-sage':'art-dark');});
      [[357,176,357,112],[404,204,452,179],[404,260,451,293],[357,288,357,347],[309,260,264,286]].forEach(a=>{line(...a);circle(a[2],a[3],9,'art-sage');});
      path('M319 213 L357 190 L392 211 M391 250 L357 274 L320 251', 'art-vein');
    };
    // Broad translucent forms give every family the reference's paper/ink composition.
    path('M441 111 C369 126 349 230 289 287 C220 353 234 412 219 440 L440 440Z','art-haze');
    if (['botanical','cellular','ecology','veterinary'].includes(visual.family)) {
      path('M316 -20 C324 41 374 72 444 99 L454 -12Z','art-sage');
      botanical();
      if (visual.family === 'cellular') cell(418,298,87);
      if (visual.family === 'ecology') path('M279 432 L347 304 L378 354 L412 279 L475 440Z','art-wash');
      if (visual.family === 'veterinary') {
        path('M367 329 C337 357 342 395 368 384 C385 378 393 393 410 386 C437 374 416 336 393 326Z','art-dark');
        [[347,326],[369,302],[395,301],[419,320]].forEach(([x,y])=>ellipse(x,y,9,14,'art-sage'));
      }
    } else if (visual.family === 'neuronal') {
      path('M351 310 C330 286 329 268 331 226 C330 167 303 123 287 82 M345 306 C376 283 382 246 401 215 M344 316 C307 306 288 306 266 292 M344 326 C324 361 313 391 286 430 M360 328 C392 351 409 389 416 450','art-neurite');
      path('M326 208 C296 192 286 173 278 137 M319 164 C344 138 349 114 346 76 M306 128 C274 119 260 98 259 60 M293 96 C311 70 317 43 317 12 M284 81 C278 50 271 27 265 7 M332 241 C360 223 365 193 371 167 M373 273 C407 269 425 253 443 232 M401 215 C394 188 405 173 413 150 M389 241 C418 217 436 205 451 172 M300 308 C286 278 268 259 245 251 M277 299 C250 312 234 312 218 301 M322 366 C290 358 270 368 249 391 M312 389 C326 407 329 427 327 450 M383 352 C412 349 429 357 451 377 M400 385 C373 395 370 415 369 442','art-branch');
      path('M278 139 L258 128 L249 108 M276 132 L287 106 M346 92 L362 70 L368 42 M348 115 L372 107 L385 83 M263 72 L242 53 L238 34 M307 54 L296 33 L298 8 M372 177 L389 160 L390 138 M412 158 L426 148 L430 126 M426 251 L424 229 M276 272 L279 248 L270 227 M251 258 L239 239 L222 232 M256 307 L243 326 L222 338 M274 366 L261 349 L244 347 M292 420 L268 424 L251 439 M320 420 L307 437 M422 354 L426 333 L442 321 M388 404 L406 424 L410 444','art-twig');
      path('M320 310 Q345 319 349 276 Q353 310 393 298 Q367 321 392 354 Q360 333 338 364 Q348 334 308 338 Q335 327 320 310Z','art-sage');
      circle(354,323,17,'art-dark'); circle(360,319,5,'art-sage');
      [[309,230],[290,269],[395,284],[419,104],[371,59],[411,369],[269,330]].forEach(([x,y],i)=>circle(x,y,2+i%3,'art-sage'));
    } else if (visual.family === 'network' || visual.family === 'decision' || visual.family === 'community') {
      circle(443,432,109,'art-sage'); graph(visual.family === 'decision');
      if (visual.family === 'community') [[308,361],[364,389],[416,356]].forEach(([x,y])=>{circle(x,y-23,10,'art-dark');path(`M${x-18} ${y+19} Q${x-21} ${y-13} ${x} ${y-8} Q${x+21} ${y-13} ${x+18} ${y+19}Z`,'art-sage');});
    } else if (visual.family === 'orbital' || visual.family === 'geometry' || visual.family === 'energy') {
      circle(452,376,115,'art-dark');
      for (let i=0;i<5;i++) {
        const orbit=ellipse(425,265,92+i*28,131+i*23,i%2?'art-orbit':'art-line');
        orbit.setAttribute('transform',`rotate(${visual.family==='geometry'?25:32+i*7} 425 265)`);
      }
      [[321,86,10],[401,204,19],[250,254,9],[321,322,13]].forEach(([x,y,r])=>circle(x,y,r,'art-sage'));
      if (visual.family === 'geometry') { path('M276 329 L350 162 L432 330Z','art-line');line(350,162,352,402); }
      if (visual.family === 'energy') { circle(383,113,36,'art-wash'); for(let i=0;i<12;i++){const a=i*Math.PI/6;line(383+Math.cos(a)*42,113+Math.sin(a)*42,383+Math.cos(a)*63,113+Math.sin(a)*63);} }
    } else if (visual.family === 'business' || visual.family === 'statistical') {
      circle(466,-5,99,'art-sage'); chart(visual.family === 'business');
      path('M251 440 Q345 361 451 352 L451 445Z','art-ivory');
    } else if (visual.family === 'cognitive') {
      const profile='M247 440 C250 387 315 374 317 346 C319 329 283 312 286 274 C289 237 328 220 361 237 C380 247 380 261 386 278 L397 295 Q399 301 386 302 L384 316 Q374 323 378 334 Q378 345 354 347 C341 362 362 387 398 440Z';
      for(let i=0;i<4;i++) path(profile,i===3?'art-dark':'art-sage',svgNode('g',{transform:`translate(${i*27-45} ${i*-18+28})`,opacity:.27+i*.12},art));
      circle(402,95,30,'art-wash'); path('M339 -4 Q359 48 443 59 L449 -4Z','art-sage');
    } else if (visual.family === 'molecular' || visual.family === 'apparatus' || visual.family === 'pharmaceutical') {
      molecule();
      if (visual.family === 'apparatus') { path('M356 315 L356 350 L320 415 Q317 426 331 428 L418 428 Q432 426 426 414 L389 350 L389 315 M349 315 L397 315','art-stem');path('M340 389 L326 417 L420 417 L404 389Z','art-sage'); }
      if (visual.family === 'pharmaceutical') { const g=svgNode('g',{transform:'rotate(35 369 365)'},art);rect(345,308,49,116,'art-cell',g,24);path('M345 365 L394 365 L394 400 Q369 443 345 400Z','art-sage',g);line(345,365,394,365,g); }
    } else if (visual.family === 'microbial') {
      cell(386,306,100); cell(328,125,45); cell(439,91,31);
      for(let i=0;i<16;i++){const a=i*Math.PI/8;line(386+Math.cos(a)*100,306+Math.sin(a)*100,386+Math.cos(a)*112,306+Math.sin(a)*112);}
    } else if (visual.family === 'structural' || visual.family === 'crystalline') {
      for(let row=0;row<4;row++) for(let col=0;col<3;col++) {
        const x=278+col*62+(row%2)*31,y=174+row*66;
        path(`M${x} ${y} l31 -18 l31 18 v36 l-31 18 l-31 -18Z M${x} ${y} l31 18 l31 -18 M${x+31} ${y+18} v36`, 'art-line');
        if(visual.family==='crystalline') path(`M${x+31} ${y+18} l31 -18 v36 l-31 18Z`,'art-cell');
        else {line(x,y,x+62,y+36);circle(x,y,4,'art-dark');}
      }
    } else if (visual.family === 'geological') {
      for(let i=0;i<10;i++) path(`M${265-i*5} 452 C${225+i*7} ${326-i*11} ${472-i*8} ${345-i*13} ${368+i*4} ${220-i*16} S${397-i*2} ${88-i*9} 463 ${30+i*6}`,'art-line');
      path('M277 440 L345 283 L381 344 L411 238 L476 440Z','art-sage');path('M345 283 L355 346 L335 332 M411 238 L425 333 L401 313','art-vein');
    } else if (['anatomical','care','dental','clinical'].includes(visual.family)) {
      circle(401,305,110,'art-wash');
      if(visual.family==='dental') {
        path('M324 224 C301 185 339 159 367 176 C397 158 433 181 419 222 C407 251 413 302 395 309 C380 308 389 260 370 256 C350 256 359 310 341 311 C323 302 334 254 324 224Z','art-cell');
        path('M344 289 C353 261 351 242 345 218 Q368 204 394 220 C384 245 387 271 393 288 M368 211 L368 243 M334 191 Q348 203 367 193 Q392 204 407 191','art-line');
      }
      else if(visual.family==='clinical') {rect(344,194,37,119,'art-sage',art,4);rect(303,235,119,37,'art-sage',art,4);}
      else {path('M366 324 C344 303 302 273 305 238 C310 201 355 211 368 235 C382 201 425 211 426 242 C428 278 391 301 366 324Z','art-sage');path('M362 229 C352 207 361 191 374 182 M375 224 Q386 196 400 193 M359 267 Q335 280 331 291 M373 252 Q386 276 402 282','art-vein');}
      if(visual.family==='care') path('M288 352 Q331 358 361 390 Q375 399 398 382 L430 345 M284 380 Q341 440 376 429 Q403 424 439 375','art-stem');
      else path('M266 372 H307 L320 357 L333 388 L350 343 L366 373 H445','art-stem');
    } else if (visual.family === 'scholarly') {
      // Research article sheets, abstract lines, two columns and a small figure.
      const sheet = svgNode('g', { transform: `rotate(${visual.variant * 3 - 9} 354 305)` }, art);
      rect(272,189,145,218,'art-wash',sheet,5);
      rect(286,177,145,218,'art-cell',sheet,5);
      path('M286 177 H407 L431 201 V395 H286Z','art-wash',sheet);
      path('M407 177 V201 H431 M286 177 H407 L431 201 V395 H286Z','art-line',sheet);
      rect(300,217,94,5,'art-sage',sheet,2);
      rect(300,228,70,3,'art-sage',sheet,1);
      for(let i=0;i<4;i++) line(300,244+i*6,415-(i===3?22:0),244+i*6,sheet);
      for(let i=0;i<13;i++) line(300,282+i*7,347,282+i*7,sheet);
      rect(359,282,55,43,'art-cell',sheet,2);
      path(`M364 318 L373 ${309-visual.variant} L384 312 L397 ${297+visual.variant} L409 289`,'art-stem',sheet);
      for(let i=0;i<6;i++) line(359,338+i*7,413-(i===5?13:0),338+i*7,sheet);
      circle(411,94,24,'art-wash');
    } else {
      // Preserve the classified Humanities manuscript composition.
      if(visual.family==='manuscript') {path('M289 387 V168 C289 88 427 88 427 168 V387 M306 387 V171 C306 110 410 110 410 171 V387','art-stem');line(279,390,443,390);}
      const folio=svgNode('g',{transform:'rotate(-12 366 332)'},art);
      path('M270 286 Q325 274 365 299 Q403 275 455 282 L455 404 Q406 395 365 420 Q324 395 270 411Z','art-cell',folio);
      path('M365 299 V420 M276 417 Q326 402 365 427 Q410 405 455 411','art-line',folio);
      for(let i=0;i<6;i++){line(283,310+i*13,343,318+i*13,folio);line(382,315+i*13,437,304+i*13,folio);}
      circle(411,94,24,'art-wash');
    }
    // Subfield controls subtle ink weight; paper seed controls placement/orientation.
    svg.setAttribute('data-motif', visual.motif);
    return svg;
  }
  function renderCover(paper) {
    const visual = getAcademicVisual(paper);
    const cover = document.createElement('div');
    cover.className = `academic-cover academic-${visual.domainKey} motif-${visual.motif} variant-${visual.variant}`;
    const icon = document.createElement('i');
    icon.className = `ti ${visual.icon}`;
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = visual.subfieldName || visual.fieldName || 'Research paper';
    cover.title = [visual.fieldName, visual.subfieldName].filter(Boolean).join(' / ') || 'Unclassified research paper';
    cover.appendChild(icon);
    cover.appendChild(label);
    return cover;
  }
  function renderDetails(container, paper) {
    container.replaceChildren();
    const academic = classification(paper);
    container.hidden = !academic;
    if (!academic) return;
    const heading = document.createElement('h3');
    heading.textContent = 'Academic classification';
    container.appendChild(heading);
    const list = document.createElement('dl');
    for (const [key, label] of [['domain', 'Domain'], ['field', 'Academic field'], ['subfield', 'Subfield'], ['primaryTopic', 'Primary topic']]) {
      if (!academic[key]) continue;
      const term = document.createElement('dt');
      term.textContent = label;
      const value = document.createElement('dd');
      value.textContent = academic[key].name;
      list.appendChild(term);
      list.appendChild(value);
    }
    container.appendChild(list);
  }
  function matches(paper, selected) {
    const academic = classification(paper);
    if (selected.domain === 'unclassified') return !academic;
    return ['domain', 'field', 'subfield'].every(key => !selected[key] || selected[key] === 'all' || academic?.[key]?.id === selected[key]);
  }
  function options(papers, level, selected) {
    const parents = level === 'field' ? ['domain'] : level === 'subfield' ? ['domain', 'field'] : [];
    const applicable = Object.fromEntries(parents.map(key => [key, selected[key]]));
    const values = new Map();
    for (const paper of papers) {
      const node = classification(paper)?.[level];
      if (node && matches(paper, applicable) && !values.has(node.id)) values.set(node.id, node.name);
    }
    return [...values].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }
  return { classification, getAcademicVisual, renderCover, renderArtwork, renderDetails, matches, options };
})();
