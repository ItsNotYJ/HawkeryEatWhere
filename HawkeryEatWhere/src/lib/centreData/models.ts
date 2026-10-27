// Shared Centre and Closure models.
// The server adapter builds these records and the browser parses the same shapes back
// from the Centre Data Endpoint payload, so both sides read one definition.
// This file holds types only and uses no Node or DOM API, which lets both build
// projects include it without leaking server code into the browser bundle.

// Keep the publisher update time separate from the time the server fetched the data.
export type DatasetSource = {
  datasetId: string
  url: string
  lastUpdatedAt: string
  fetchedAt: string
}

export type Dataset<T> = { records: T[]; source: DatasetSource }

// Optional source fields stay null so callers can show only the details they have.
// Location type separates NEA centres from individual GoWhere merchants.
export type CentreRecord = {
  id: string
  name: string
  address: string | null
  postalCode: string | null
  latitude: number
  longitude: number
  centreType: 'hawker centre' | 'supermarket' | 'hawker or heartland merchant'
  budgetMeal?: boolean
  source?: DatasetSource
  stallCount: number | null
  status: string | null
  photoUrl: string | null
}

// A missing date means the publisher has not confirmed that end of the period.
// Period IDs identify rows in the current dataset response and are not stored in Firestore.
export type ClosurePeriod = {
  id: string
  startDate: string | null
  endDate: string | null
  reason: 'cleaning' | 'otherWorks'
  remarks: string | null
}

// Unconfirmed dates include publisher placeholders and periods with only one known date.
export type ClosureRecord = {
  name: string
  address: string
  postalCode: string | null
  periods: ClosurePeriod[]
  hasUnconfirmedDates: boolean
}
