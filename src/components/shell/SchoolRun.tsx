/** A single panoramic illustration for the sign-in screen. */
export function SchoolRun() {
  return (
    <svg aria-hidden="true" viewBox="0 0 420 130" className="school-run">
      <circle cx="316" cy="46" r="31" fill="#ffdf80" />
      <path d="M0 70 49 42Q55 39 62 43L98 62 187 21Q196 17 204 21L261 48 285 39 348 62 420 33V117H0Z" fill="#4888d2"/>
      <path d="M0 50Q36 52 84 73L139 58Q163 52 201 67L226 78Q316 44 420 66V124H0Z" fill="#205fab"/>
      <path d="M75 25h52m-41-6h22m130 4h27m-17-5h9" stroke="#c8e5ff" strokeWidth="3" strokeLinecap="round"/>
      <g fill="#f9f5e7">
        <path d="M275 71h112v37H275z"/>
        <path d="M311 58 331 42 351 58v50h-40z"/>
      </g>
      <path d="M271 70h120m-85-10 25-20 25 20" stroke="#102b54" strokeWidth="5" strokeLinejoin="round"/>
      <path d="M323 108V86a8 8 0 0 1 16 0v22m-56-30h8v10h-8zm13 0h8v10h-8zm62 0h8v10h-8zm13 0h8v10h-8z" fill="#265590"/>
      <circle cx="331" cy="64" r="7" fill="#fff" stroke="#0c356d" strokeWidth="2"/>
      <path d="M331 60v4l3 2" stroke="#0c356d" strokeWidth="1.8" fill="none"/>
      {[14,37,256,403].map((x,i)=><g key={x} transform={`translate(${x} 107) scale(${i%2?0.72:1})`}>
        <rect x="-13" y="-63" width="26" height="51" rx="13" fill={i%2?'#7fc875':'#52b996'}/>
        <path d="M0 0v-41m0 20-7-8m7-2 6-6" stroke="#113562" strokeWidth="3" fill="none"/>
      </g>)}
      <path fill="#112d55" d="M0 104h420v26H0z"/>
      <path stroke="#9bb7d5" strokeDasharray="21 21" strokeWidth="2" d="M0 118h420"/>
      <g transform="translate(65 32)">
        <rect x="1" y="6" width="158" height="65" rx="11" fill="#d0ff41"/>
        <path d="M144 6h9q9 0 12 10l9 27 12 4q6 2 6 8v15h-48z" fill="#d0ff41"/>
        <path d="M4 42h168l-9-27q-1-5-9-5H4z" fill="#102846"/>
        {[9,35,61,87,113,141].map(x=><rect key={x} x={x} y="15" width={x===141?17:22} height="22" rx="3" fill="#8accff"/>)}
        <path fill="#d2efff" d="M10 15h16L10 31zm52 0h16L62 31zm52 0h16l-16 16z"/>
        <path stroke="#164066" strokeWidth="3" d="M5 53h130m-130 6h130"/>
        <rect x="107" y="12" width="29" height="55" rx="3" fill="#102846"/>
        <path stroke="#86c6ef" strokeWidth="9" d="M115 17v39m13-39v39"/>
        <path stroke="#102846" strokeWidth="6" strokeLinecap="round" d="M2 69h188"/>
        <path d="M160 9h15v13" stroke="#102846" strokeWidth="4" fill="none"/>
        <rect x="181" y="53" width="11" height="7" rx="2" fill="#fff"/>
        <rect x="1" y="45" width="6" height="10" rx="2" fill="#ff724c"/>
        {[32,159].map(x=><g key={x}><circle cx={x} cy="68" r="14" fill="#071b36"/><circle cx={x} cy="68" r="7.5" fill="#e0eeff"/><circle cx={x} cy="68" r="3" fill="#577291"/></g>)}
      </g>
    </svg>
  );
}
