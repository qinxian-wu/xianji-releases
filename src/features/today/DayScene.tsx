/** The sky follows local time. Night mode keeps a low luminance even in daylight. */
export function DayScene({ minute }: { minute: string }) {
  const hour = Number(minute.slice(11, 13));
  const night = hour < 6 || hour >= 19;
  const dusk = hour >= 16 && hour < 19;
  return (
    <svg
      className="day-scene"
      viewBox="0 0 370 158"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--sky-top)" />
          <stop offset="0.68" stopColor="var(--sky-edge)" />
          <stop offset="1" stopColor="var(--water)" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="var(--veil)" />
          <stop offset="0.36" stopColor="var(--veil)" stopOpacity=".94" />
          <stop offset=".57" stopColor="var(--veil)" stopOpacity=".72" />
          <stop offset=".79" stopColor="var(--veil)" stopOpacity="0" />
        </linearGradient>
        <g id="pine" fill="currentColor">
          <path d="M0 -30L-4 -19L-2 -20L-6 -12L-3 -13L-8 -5L-4 -6L-9 0Q0 -3 9 0L4 -7L8 -6L3 -14L6 -13L2 -20L4 -19Z" />
          <path d="M-.6 -3h1.2v6h-1.2z" />
        </g>
        <path id="bird" d="M-6 -1Q-1 -1 0 2Q1 -2 6 -3Q1 -1 0 3Q-2 0 -6 -1" fill="currentColor" />
      </defs>
      <rect width="370" height="158" fill="url(#sky)" />
      {night ? (
        <g fill="var(--sun)">
          <path d="M304 20a19 19 0 1 0 19 25a18 18 0 0 1 -19 -25" />
          {[
            [215, 16],
            [239, 57],
            [262, 34],
            [339, 12],
            [347, 34],
            [285, 12],
            [224, 39],
            [265, 12],
            [318, 66],
            [360, 51],
          ].map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={i % 3 ? 0.8 : 1.35} opacity={i % 2 ? 0.65 : 1} />
          ))}
          <path d="M270 48l1 4 4 1-4 1-1 4-1-4-4-1 4-1zm60-24 1 3 3 1-3 1-1 3-1-3-3-1 3-1z" />
        </g>
      ) : (
        <>
          <circle cx="300" cy={dusk ? 71 : 49} r="36" fill="var(--sun)" opacity=".15" />
          <circle cx="300" cy={dusk ? 71 : 49} r="23" fill="var(--sun)" />
          <path
            fill="var(--sky-edge)"
            opacity=".8"
            d="M245 57h96q-13 -3 -31 -2l-31 -1zm34 7h60l-22 -2 -21 1zM183 19h70l-44 -2z"
          />
          <g color="var(--ridge)">
            <use href="#bird" transform="translate(249 37)" />
            <use href="#bird" transform="translate(232 46) scale(.8)" />
            <use href="#bird" transform="translate(263 25) scale(.6)" />
          </g>
        </>
      )}
      <path
        fill="var(--far)"
        d="M0 112V76Q133 57 190 84L214 72L227 74L258 62L267 64L298 78L309 76L352 55L370 59V112Z"
      />
      <path
        fill="var(--middle)"
        d="M100 111L187 88Q197 85 220 90T257 88L277 81L311 87L334 79L345 81L370 73V111Z"
      />
      <path fill="var(--water)" d="M0 106H370V158H0z" />
      <path fill="var(--ridge)" d="M370 70Q348 79 330 79T296 91T244 106H370Z" />
      <g color="var(--ridge)">
        {[
          [307, 88, 0.32],
          [315, 88, 0.44],
          [322, 86, 0.28],
          [327, 84, 0.6],
          [333, 85, 0.5],
          [343, 82, 0.78],
          [351, 77, 0.45],
          [361, 81, 1],
          [369, 80, 0.85],
        ].map(([x, y, k]) => (
          <use key={x} href="#pine" transform={`translate(${x} ${y}) scale(${k})`} />
        ))}
      </g>
      <g fill="var(--sky-edge)" opacity=".87">
        <path d="M152 108H353L297 110H218ZM243 118l64 -1 -6 2h-45ZM165 131l83 -1 -16 2h-50zm97 -6h58l-13 2zM196 114h79l-50 2z" />
        <path
          fill="var(--sun)"
          d="M274 111h51l-8 2h-31zm12 4h27l-3 1h-22zm3 6h18l-5 1zm-10 9h25l-4 1z"
        />
      </g>
      <g color="var(--near)">
        <path
          fill="currentColor"
          d="M370 101Q341 108 323 124L299 127Q273 131 247 146L195 158H370Z"
        />
        {[
          [290, 132, 0.45],
          [303, 128, 0.64],
          [311, 128, 0.45],
          [321, 127, 0.85],
          [348, 116, 1.24],
          [354, 115, 0.83],
          [366, 111, 1.72],
        ].map(([x, y, k]) => (
          <use key={x} href="#pine" transform={`translate(${x} ${y}) scale(${k})`} />
        ))}
        <path fill="var(--hut)" d="M327 114l7 -7 7 7v9h-14z" />
        <path fill="currentColor" d="M324 116l10 -11 10 11h-3l-7 -7 -7 7zM332 118h3v6h-3z" />
        <path fill="var(--sun)" d="M337 116h3v3h-3z" />
      </g>
      <path d="M0 131Q62 117 123 129T210 150L267 158H0" fill="var(--ridge)" opacity=".45" />
      <rect width="370" height="158" fill="url(#mist)" />
    </svg>
  );
}
