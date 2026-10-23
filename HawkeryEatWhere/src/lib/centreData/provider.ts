// Chooses the Centre Data Access Module implementation.
// Flipping VITE_USE_REAL_CENTRE_DATA swaps the in-repo stub for the deployed HTTPS
// module with no change to the screens that call it, matching the contract provider.
import type { CentreDataModule } from './centreData'
import { httpCentreData } from './http'
import { stubCentreData } from './stub'

// Vite exposes the flag as a string, so compare against 'true' instead of testing
// truthiness, where the string "false" would select the live endpoint.
export function getCentreData(): CentreDataModule {
  return import.meta.env.VITE_USE_REAL_CENTRE_DATA === 'true' ? httpCentreData : stubCentreData
}
