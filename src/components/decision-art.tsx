/** Three translucent plates and a shared signal path. */
export function DecisionArt() {
  return <svg className="decision-art" viewBox="0 0 640 540" fill="none" aria-hidden="true">
    <defs>
      <pattern id="dots" width="21" height="21" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.15" fill="#699f99" opacity=".42"/></pattern>
      <radialGradient id="fade"><stop offset=".46" stopColor="white"/><stop offset="1" stopColor="white" stopOpacity="0"/></radialGradient>
      <mask id="field"><rect width="640" height="540" fill="url(#fade)"/></mask>
      <linearGradient id="glass" x2=".9" y2=".5"><stop stopColor="#b2ecdf"/><stop offset=".42" stopColor="#faffff" stopOpacity=".8"/><stop offset="1" stopColor="#7ed7c7" stopOpacity=".63"/></linearGradient>
      <linearGradient id="jade" x2=".92" y2=".58"><stop stopColor="#004d50"/><stop offset=".52" stopColor="#008b80"/><stop offset="1" stopColor="#17ceb1"/></linearGradient>
      <linearGradient id="edge">
        {['#468c89','#eaffff','#8dcecc','#478985','#d6ffff','#eaffff','#5bb5ad','#2b7774','#a7fff5','#408f89'].map((color,i)=><stop key={i} offset={[0,.03,.12,.43,.49,.5,.53,.88,.976,1][i]} stopColor={color}/>)}
      </linearGradient>
      <filter id="blur" x="-60%" y="-70%" width="220%" height="260%"><feGaussianBlur stdDeviation="17"/></filter>
      <path id="plate" d="M-203 -12 -24 -111 Q0 -124 24 -111 L203 -12 Q225 0 203 12 L24 111 Q0 124 -24 111 L-203 12 Q-225 0 -203 -12Z"/>
      <g id="rim">
        <path d="M-214 0V17 Q-214 24 -203 30 L-24 129 Q0 142 24 129 L203 30 Q214 24 214 17 V0" fill="url(#edge)" stroke="#448e89" strokeWidth=".8"/>
        <use href="#plate" y="15" stroke="#fff" opacity=".8"/>
      </g>
      <g id="trace" stroke="currentColor" strokeWidth="1.4">
        {[0,1,2,3,4].map(i=><g key={i} transform={`translate(${i*13} ${i*7})`}><path d="M-46 -16 -99 13 H-130 L-150 24"/><ellipse cx="-153" cy="26" rx="4" ry="2.4" fill="currentColor"/></g>)}
      </g>
    </defs>
    <rect width="640" height="540" fill="url(#dots)" mask="url(#field)"/>
    <g transform="translate(320 349)">
      <use href="#plate" y="49" fill="#004e50" opacity=".32" filter="url(#blur)"/>
      <g stroke="#47958d" strokeDasharray="4 5" opacity=".58"><path d="M-309 -54 0 117 309 -54 M-308 52 0 -117 308 52 M0 117V180 M-214 -217V60 M214 -217V60"/></g>
      {[0,-96,-192].map((y,i)=><g key={y} transform={`translate(0 ${y})`}>
        <use href="#rim"/>
        <use href="#plate" fill={i===1?'url(#jade)':'url(#glass)'} stroke="white" strokeWidth="2"/>
        <use href="#plate" transform="scale(.947)" stroke={i===1?'#83ffe7':'white'} opacity=".86"/>
        {i!==2 && <use href="#plate" transform="scale(.74)" fill="#005454" filter="url(#blur)" opacity=".42"/>}
        <g color={i===1?'#acffeb':'#22887f'} opacity={i===2?.66:.52}>
          <use href="#trace"/><use href="#trace" transform="rotate(180)"/>
          <use href="#trace" transform="scale(-1 1)"/><use href="#trace" transform="scale(1 -1)"/>
        </g>
        {[0,1,2].map(n=><ellipse key={n} cx={127+n*12} cy={65-n*6.6} rx="3" ry="3.5" fill="#edfffa"/>)}
      </g>)}
      <g transform="translate(0 -194)">
        <use href="#plate" transform="scale(.37)" fill="#005d56" filter="url(#blur)"/>
        <use href="#plate" transform="scale(.36)" fill="#063e42" stroke="#defdf2" strokeWidth="4"/>
        <use href="#plate" transform="translate(0 -9) scale(.36)" fill="url(#jade)" stroke="white" strokeWidth="3"/>
        <g transform="translate(0 -10) matrix(1 .55 -1 .55 0 0)" stroke="white" strokeWidth="6" strokeLinecap="round"><path d="M-16 13V3 M-5 13V-6 M6 13V-15 M17 13V-23"/></g>
      </g>
    </g>
  </svg>;
}
