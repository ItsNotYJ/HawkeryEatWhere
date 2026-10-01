import './simulatedValue.css'

// Shared label for every Simulated Surface. Renders an integer-cents value
// alongside a visible "simulated" label so no amount is ever shown as real
// money or official CDC value. (R15 AC1, R15 AC2)
type SimulatedValueProps = {
  cents: number
  label?: string
}

// Integer cents to a plain decimal string, no currency symbol so it is never
// mistaken for real money.
const formatCents = (cents: number) =>
  (Math.round(cents) / 100).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })

function SimulatedValue({ cents, label = 'simulated' }: SimulatedValueProps) {
  return (
    <span className="simulated-value">
      <span className="simulated-value-amount">{formatCents(cents)}</span>
      <span className="simulated-value-tag">{label}</span>
    </span>
  )
}

export default SimulatedValue
