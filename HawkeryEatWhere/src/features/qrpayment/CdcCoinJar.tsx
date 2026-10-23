/** Draws a decorative jar whose coin count reflects the available fraction of credited vouchers. */
export default function CdcCoinJar({ balance, credited }: { balance: number; credited: number }) {
  const coins = Math.ceil(36 * Math.min(1, Math.max(0, balance) / Math.max(credited, balance, 1)))
  return <svg className="qr-wallet-jar" viewBox="0 0 240 250" aria-hidden="true">
    <ellipse cx="120" cy="234" rx="84" ry="7" fill="#E7D7C5" />
    <path d="M52 40h136v19c0 14 18 14 18 38v108c0 18-17 25-86 25s-86-7-86-25V97c0-24 18-24 18-38Z" fill="#DFF1ED" stroke="#2D6647" strokeWidth="4" />
    <path d="M64 66c0 16-16 17-16 35v98" fill="none" stroke="#FFFDF8" strokeWidth="8" strokeLinecap="round" />
    {Array.from({ length: coins }, (_, index) => {
      const column = index % 6
      const row = Math.floor(index / 6)
      return <g key={index} transform={`translate(${58 + column * 25} ${211 - row * 24 - column % 2 * 5})`}>
        <g className="qr-wallet-coin" style={{ animationDelay: `${index * 18}ms` }}>
          <circle r="13" fill="#E8B84F" stroke="#82591C" strokeWidth="2" />
          <circle r="9" fill="none" stroke="#82591C" strokeWidth="1" />
          <path d="M0-6V6M4-4H-1a2.5 2.5 0 0 0 0 5h2a2.5 2.5 0 0 1 0 5h-5" transform="translate(0 -1)" fill="none" stroke="#82591C" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      </g>
    })}
    <path d="M185 94v105c0 9-6 12-17 15" fill="none" stroke="#FFFDF8" strokeWidth="7" strokeLinecap="round" opacity=".65" />
    <rect x="39" y="22" width="162" height="25" rx="8" fill="#FFFDF8" stroke="#2D6647" strokeWidth="4" />
    <path d="M48 38h144" stroke="#E7D7C5" strokeWidth="4" strokeLinecap="round" />
  </svg>
}
