import * as L from 'leaflet'
import type { CentreRecord } from '../../lib/centreData/models'

const PIN_PATHS = {
  hawker: '<path d="M4 13h16M5 13a7 7 0 0 0 14 0M8 17h8M9 10c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3m4 3c-1-1 1-2 0-3"/>',
  budget: '<path d="M4 12h16M5 12a7 7 0 0 0 14 0M8 16h8M8 9l2-4m3 4 2-4"/><circle cx="18" cy="6" r="3"/>',
  supermarket: '<path d="M3 4h3l2 11h11l2-8H7M9 11h10"/><circle cx="10" cy="19" r="1"/><circle cx="18" cy="19" r="1"/>',
  merchant: '<path d="M4 10h16l-2-6H6l-2 6zm1 0v10h14V10M9 20v-6h6v6M4 10c0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0 0 3 4 3 4 0"/>',
}

// Builds the shared location pin from a centre record and its selected state.
export function pinIcon(centre: CentreRecord, selected = false): L.DivIcon {
  const kind = centre.centreType === 'supermarket' ? 'supermarket' : centre.budgetMeal ? 'budget' : centre.source ? 'merchant' : 'hawker'
  return L.divIcon({
    className: `search-centre-marker search-pin-${kind}${selected ? ' is-selected' : ''}`,
    html: `<span class="search-pin-face"><svg viewBox="0 0 24 24" aria-hidden="true">${PIN_PATHS[kind]}</svg></span>`,
    iconSize: [44, 44], iconAnchor: [22, 22], popupAnchor: [0, -12],
  })
}

