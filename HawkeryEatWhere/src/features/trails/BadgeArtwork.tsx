import type { ReactNode } from 'react'

// Local vector enamel pins keep the collection sharp at every screen size.
const artwork: Record<string, ReactNode> = {
  'badge-heritage-walker': <>
    <path fill="#B93B2D" d="M30 49h60v35H30z" />
    <path fill="#FFF4E3" d="M27 49h66L82 37H38z" />
    <path d="M34 48h52M42 38v10m12-10v10m12-10v10m12-10v10" />
    <path fill="#2D6647" d="M39 57h10v14H39zm32 0h10v14H71zM55 65h10v19H55z" />
    <path d="M26 85h68M35 76h14m22 0h14" />
  </>,
  'badge-five-visits': <>
    <path fill="#E7D7C5" d="m29 50 21-9 20 9 21-9v42l-21 9-20-9-21 9z" />
    <path d="M50 42v40m20-31v40M37 76l14-11 14 9 15-13" strokeDasharray="3 5" />
    <path fill="#B93B2D" d="M73 42c0 10-13 22-13 22S47 52 47 42a13 13 0 0 1 26 0Z" />
    <circle cx="60" cy="42" r="4" fill="#FFFDF8" />
  </>,
  b_first_bite: <>
    <path fill="#B93B2D" d="M31 61h58c-2 18-12 27-29 27S33 79 31 61Z" />
    <path d="M28 61h64M48 89h24M44 65c3 8 29 8 32 0" />
    <path d="M44 57c-5-9 8-10 3-20m12 20c-5-9 8-10 3-20m12 20c-5-9 8-10 3-20" fill="none" />
    <path d="m72 34 22-9M74 39l22-7" />
  </>,
  b_kopi: <>
    <path fill="#FFFDF8" d="M37 49h39v30c0 15-39 15-39 0Z" />
    <path d="M76 55h7c17 0 14 22-7 22" fill="none" />
    <ellipse cx="56.5" cy="49" rx="19.5" ry="6" fill="#654432" />
    <path d="M33 90h52M45 36c-7-10 8-9 3-19m15 19c-7-10 8-9 3-19" fill="none" />
    <path d="M43 70h27m-27 6h27" stroke="#B93B2D" />
  </>,
  b_explorer: <>
    <path fill="#2D6647" d="M34 82h52v8H34zM43 57h34v25H43z" />
    <path fill="#FFFDF8" d="M48 57V40l12-9 12 9v17z" />
    <path d="M60 31V21m-9 25h18m-14 7h10m-5 4v19M47 83v-6h26v6" />
    <path fill="#B93B2D" d="m60 21 17 4-17 5z" />
    <circle cx="60" cy="43" r="2" fill="#B93B2D" stroke="none" />
  </>,
  b_trailblazer: <>
    <path d="M30 82c3-20 42 3 40-16S43 55 52 42" fill="none" strokeDasharray="4 5" />
    <path fill="#2D6647" d="m70 30 21 7-21 9z" />
    <path d="M70 30v30M27 90h65" />
    <path fill="#B93B2D" d="m41 30 4 8 9 1-6 6 1 9-8-4-8 4 2-9-7-6 9-1z" />
  </>,
  b_regular: <>
    <path fill="#B93B2D" d="M62 26c4 23 22 22 22 43a24 24 0 0 1-48 0c0-12 8-21 14-25-2 13 3 18 6 17 6-3-3-19 6-35Z" />
    <path fill="#F3CB73" d="M61 60c3 10 12 13 12 21a12 12 0 0 1-24 0c0-9 9-10 12-21Z" stroke="none" />
  </>,
}

export default function BadgeArtwork({ id }: { id: string }) {
  return <svg className="trails-badge-art" viewBox="0 0 120 128" aria-hidden="true" focusable="false">
    <path d="m34 91-4 32 19-10 11 11 10-11 19 10-4-32" fill="#B93B2D" />
    <circle cx="60" cy="59" r="52" fill="#E8BC66" stroke="#7F6200" strokeWidth="2" />
    <circle cx="60" cy="59" r="45" fill="#FFF4E3" stroke="#7F6200" strokeWidth="1.5" />
    <path d="m26 26 2 5 5 2-5 2-2 5-2-5-5-2 5-2zm68 52 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#7F6200" />
    <g stroke="#654432" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {artwork[id] ?? <path fill="#2D6647" d="m60 31 9 18 20 3-15 14 4 20-18-10-18 10 4-20-15-14 20-3z" />}
    </g>
  </svg>
}
