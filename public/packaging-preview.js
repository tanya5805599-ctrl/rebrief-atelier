// Editable studio study: geometry, print and lighting are rendered from project parameters.
// This is a concept illustration, not a photograph or an AI generation result.
export function renderPackaging(c,variant,e) {
  const safe=(value,fallback)=>/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
  const paper=safe(c.color,'#c6c5b5'),ink=safe(c.accent,'#262b26'),back=safe(c.background,'#d9d6ce');
  const mix=(hex,target,amount)=>'#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*(1-amount)+target*amount).toString(16).padStart(2,'0')).join('');
  const brand=e(String(c.brand).slice(0,24)),line=e(String(c.line).slice(0,60));
  const bold=c.layout==='bold',technical=c.layout==='technical',density=Number(c.density)||42;
  const direction=String((technical?2:bold?3:1)+variant).padStart(2,'0');
  const font=bold?'Arial,Helvetica,sans-serif':technical?'Arial,Helvetica,sans-serif':'Georgia,Times New Roman,serif';
  const label=(w,h)=>`<g fill="${ink}" font-family="Arial,Helvetica,sans-serif">
    <text x="${w*.115}" y="${h*.19}" font-family="${font}" font-weight="${bold?700:400}" font-size="${Math.min(w*(bold?.24:.19),w*.82/(Math.max(String(c.brand).length,1)*.58))}" letter-spacing="${bold?-.8:.5}">${brand}</text>
    ${technical?`<path d="M${w*.115} ${h*.28}H${w*.885}" stroke="${ink}" stroke-width=".7"/><text x="${w*.115}" y="${h*.36}" font-family="monospace" font-size="${w*.043}">FORMULATION / N° 01</text>`:bold?`<rect x="${w*.115}" y="${h*.29}" width="${w*.77}" height="${h*.12}" fill="${ink}"/><text x="${w*.15}" y="${h*.37}" fill="${paper}" font-size="${w*.06}" letter-spacing="2">DAILY RITUALS</text>`:`<circle cx="${w*.5}" cy="${h*.43}" r="${w*.10}" fill="none" stroke="${ink}" stroke-width=".5"/><path d="M${w*.4} ${h*.43}H${w*.6}M${w*.5} ${h*.43-w*.1}V${h*.43+w*.1}" stroke="${ink}" stroke-width=".45"/>`}
    <text x="${w*.115}" y="${h*.65}" font-size="${Math.min(w*.045,w*.78/(Math.max(String(c.line).length,1)*.6))}" letter-spacing=".7">${line}</text>
    <text x="${w*.115}" y="${h*.73}" font-size="${w*.033}" letter-spacing=".4">A MOMENT OF QUIET.</text>
    ${density>30?`<path d="M${w*.115} ${h*.81}H${w*.885}" stroke="${ink}" stroke-width=".45" opacity=".55"/><text x="${w*.115}" y="${h*.89}" font-size="${w*.035}" letter-spacing=".5">BOTANICAL CARE</text><text x="${w*.885}" y="${h*.89}" text-anchor="end" font-size="${w*.035}">250 mL</text>`:''}
    ${density>65?`<text x="${w*.115}" y="${h*.96}" font-family="monospace" font-size="${w*.027}">REFILL / REUSE / REPEAT</text>`:''}
  </g>`;
  const box=`<g transform="translate(${c.shape==='box'?83:0} 0)">
    <path d="M380 164 566 184 566 580 380 555Z" fill="url(#paper)"/>
    <path d="M566 184 623 151 623 543 566 580Z" fill="${mix(paper,0,.18)}"/>
    <path d="M380 164 436 132 623 151 566 184Z" fill="${mix(paper,255,.27)}"/>
    <path d="M380 164 566 184 623 151M566 184V580" fill="none" stroke="${mix(paper,255,.5)}" stroke-width="1"/>
    <path d="M380 555 566 580 623 543" fill="none" stroke="${mix(paper,0,.2)}" stroke-width="1.4"/>
    <path d="M439 135 619 154" fill="none" stroke="${mix(paper,0,.2)}" opacity=".25"/>
    <g transform="matrix(1 .1075 0 1 380 164)">${label(186,392)}</g>
    <text transform="translate(592 516) rotate(-90)" fill="${ink}" font-family="Arial,sans-serif" font-size="8" letter-spacing="3" opacity=".7">DAILY / ESSENTIALS</text>
    <g transform="matrix(1 .1075 0 1 380 164)" opacity=".10"><rect width="186" height="391" filter="url(#fibre)"/></g>
  </g>`;
  const bottle=`<g transform="translate(${c.shape==='bottle'?-115:0} 0)">
    <ellipse cx="690" cy="567" rx="68" ry="13" fill="#101711" opacity=".22" filter="url(#soft)"/>
    <path d="M635 289C635 261 648 254 660 248V210H718V248C732 254 745 261 745 289L753 515Q754 557 731 565Q692 578 649 565Q626 559 627 516Z" fill="url(#bottle)" stroke="${mix(ink,0,.35)}" stroke-width=".6"/>
    <path d="M642 287Q643 269 652 266L645 523Q644 548 636 540Z" fill="#fff" opacity=".23"/>
    <path d="M739 284 747 513Q748 550 733 555" fill="none" stroke="#050b06" stroke-width="5" opacity=".26"/>
    <path d="M648 556Q689 569 733 556" fill="none" stroke="${mix(ink,255,.48)}" stroke-width="3" opacity=".65"/>
    <rect x="654" y="190" width="70" height="65" rx="7" fill="url(#cap)" stroke="#ffffff18"/>
    <ellipse cx="689" cy="192" rx="33" ry="4" fill="${mix(ink,255,.2)}"/>
    ${Array.from({length:15},(_,i)=>`<path d="M${659+i*4.2} 201V247" stroke="${i<5?'#ffffff':'#000000'}" stroke-width=".65" opacity="${i<5?'.08':'.13'}"/>`).join('')}
    <path d="M638 334Q689 327 742 334L746 496Q691 505 633 496Z" fill="url(#label)" stroke="${mix(paper,0,.25)}" stroke-width=".4"/>
    <g transform="translate(633 334)">${label(113,164)}</g>
    <path d="M638 334Q689 327 742 334" fill="none" stroke="#fff" opacity=".35"/>
    <path d="M633 496Q691 505 746 496" fill="none" stroke="#000" opacity=".16"/>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1000 667" role="img" aria-label="${brand} 包装概念">
    <defs>
      <linearGradient id="back" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${mix(back,255,.16)}"/><stop offset=".65" stop-color="${back}"/><stop offset="1" stop-color="${mix(back,0,.17)}"/></linearGradient>
      <radialGradient id="light" cx=".28" cy=".20" r=".85"><stop stop-color="#fff" stop-opacity=".30"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <linearGradient id="paper"><stop stop-color="${mix(paper,255,.10)}"/><stop offset=".5" stop-color="${paper}"/><stop offset="1" stop-color="${mix(paper,0,.08)}"/></linearGradient>
      <linearGradient id="bottle"><stop stop-color="${mix(ink,0,.32)}"/><stop offset=".12" stop-color="${mix(ink,255,.16)}"/><stop offset=".28" stop-color="${mix(ink,255,.30)}"/><stop offset=".46" stop-color="${mix(ink,255,.12)}"/><stop offset=".80" stop-color="${ink}"/><stop offset="1" stop-color="${mix(ink,0,.48)}"/></linearGradient>
      <linearGradient id="cap"><stop stop-color="${mix(ink,0,.4)}"/><stop offset=".3" stop-color="${mix(ink,255,.12)}"/><stop offset=".65" stop-color="${mix(ink,0,.12)}"/><stop offset="1" stop-color="${mix(ink,0,.65)}"/></linearGradient>
      <linearGradient id="label"><stop stop-color="${mix(paper,0,.10)}"/><stop offset=".3" stop-color="${mix(paper,255,.13)}"/><stop offset=".7" stop-color="${paper}"/><stop offset="1" stop-color="${mix(paper,0,.16)}"/></linearGradient>
      <filter id="soft" x="-60%" y="-200%" width="240%" height="500%"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="cast" x="-20%" y="-150%" width="160%" height="450%"><feGaussianBlur stdDeviation="12"/></filter>
      <filter id="fibre"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feBlend in="SourceGraphic" mode="multiply"/></filter>
    </defs>
    <rect width="1000" height="667" fill="url(#back)"/>
    <rect width="1000" height="667" fill="url(#light)"/>
    <path d="M0 536 1000 476V667H0Z" fill="${mix(back,0,.12)}" opacity=".20"/>
    <path d="M0 536 1000 476" fill="none" stroke="#fff" opacity=".09"/>
    <g font-family="Arial,Helvetica,sans-serif" fill="${ink}">
      <text x="53" y="56" font-size="10" letter-spacing="3">${brand} / OBJECT STUDIES</text>
      <text x="53" y="186" font-family="Georgia,serif" font-size="39" letter-spacing="-.5">The quiet</text>
      <text x="53" y="232" font-family="Georgia,serif" font-size="39" letter-spacing="-.5">of everyday.</text>
      <path d="M54 264H104" stroke="${ink}" stroke-width=".8" opacity=".5"/>
      <text x="53" y="291" font-size="9" letter-spacing="2" opacity=".7">FORM / MATERIAL / RITUAL</text>
      <text x="53" y="625" font-family="monospace" font-size="9" letter-spacing="1.4" opacity=".7">DIRECTION ${direction} / ${e(String(c.layout).toUpperCase())}</text>
      <text x="947" y="625" text-anchor="end" font-family="monospace" font-size="8" letter-spacing="1.3" opacity=".65">EDITABLE CONCEPT STUDY</text>
    </g>
    <g fill="#152018" opacity=".22" filter="url(#cast)">
      ${c.shape!=='bottle'?'<path d="M383 546 561 570 847 606 685 586Z"/>':''}
      ${c.shape!=='box'?'<path d="M642 551 740 549 922 593 815 605Z"/>':''}
    </g>
    <g transform="translate(${variant===1?12:0} ${variant===2?-8:0})">${c.shape!=='bottle'?box:''}${c.shape!=='box'?bottle:''}</g>
    <rect width="1000" height="667" filter="url(#fibre)" opacity=".022"/>
  </svg>`;
}
