import './tierIcon.css'

export default function TierIcon({ tier }: { tier: string }) {
  return <svg className={`tier-icon tier-icon--${tier.toLowerCase()}`} viewBox="0 0 48 48" role="img" aria-label={`${tier} membership`}>
    <path className="tier-icon-shadow" d="M9 36h30v5H9z" />
    <path className="tier-icon-crown" d="m5 13 11 8L24 6l8 15 11-8-5 22H10z" />
    <path className="tier-icon-edge" d="M11 35h26v5H11z" />
    <path className="tier-icon-jewel" d="m24 21 4 5-4 5-4-5z" />
    <circle cx="5" cy="12" r="3" /><circle cx="24" cy="6" r="3" /><circle cx="43" cy="12" r="3" />
  </svg>
}
