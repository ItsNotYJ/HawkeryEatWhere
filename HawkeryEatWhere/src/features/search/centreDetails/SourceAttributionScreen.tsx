import { useEffect, useRef } from 'react'
import type { DatasetSource } from '../../../lib/centreData/models'

// Show dataset and mapping credits in a separate view without losing the selected location.
export default function SourceAttributionScreen({ source, isGoWhere, onBack }: {
  source: DatasetSource
  isGoWhere: boolean
  onBack: () => void
}) {
  const backRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { backRef.current?.focus() }, [])
  return <section className="centre-details modal-panel" aria-labelledby="source-attribution-title">
    <header className="centre-details-toolbar"><button ref={backRef} type="button" className="centre-details-icon" aria-label="Back to location details" onClick={onBack}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6" /></svg></button><span>Data sources</span></header>
    <h2 id="source-attribution-title" className="search-title">Data sources and attribution</h2>
    <h3 className="search-subtitle">{isGoWhere ? 'GoWhere CDC voucher locations' : 'NEA hawker centres'}</h3>
    <p>Contains information from {isGoWhere ? 'GoWhere CDC voucher locations, GovTech' : 'NEA Hawker Centres via data.gov.sg'}, accessed on {source.fetchedAt.slice(0, 10)}.</p>
    <p>Source: <a href={source.url} target="_blank" rel="noreferrer">{isGoWhere ? 'GoWhere CDC voucher locations, GovTech' : 'NEA via data.gov.sg'}</a>.</p>
    <p>Publisher last updated {source.lastUpdatedAt.slice(0, 10)}. Retrieved {source.fetchedAt.slice(0, 10)}.</p>
    <p>Made available under the <a href="https://data.gov.sg/open-data-licence" target="_blank" rel="noreferrer">Singapore Open Data Licence v1.0</a>. This application is not endorsed by the Singapore Government.</p>
    {isGoWhere ? <>
      <p>GoWhere supplies separate supermarket and hawker or heartland merchant listings. Budget meals use the published merchant flag. Listings without usable coordinates are omitted.</p>
      <p>Listing indicates CDC acceptance, not payment through this app. Confirm acceptance with the merchant before purchase. Meal names and prices are not supplied. Please check your local maps for the most up-to-date opening hours before visiting.</p>
    </> : null}
    <h3 className="search-subtitle">Map and address services</h3>
    <p>Basemap and in app routing by <a href="https://www.onemap.gov.sg/" target="_blank" rel="noreferrer">OneMap</a>, © contributors and <a href="https://www.sla.gov.sg/" target="_blank" rel="noreferrer">Singapore Land Authority</a>. Required logo and attribution remain visible on the map.</p>
    <p>Postal lookup uses <a href="https://www.maptiler.com/" target="_blank" rel="noreferrer">MapTiler</a>. Centre closure information is supplied by <a href="https://data.gov.sg/datasets/d_bda4baa634dd1cc7a6c7cad5f19e2d68/view" target="_blank" rel="noreferrer">NEA Dates of Hawker Centres Closure via data.gov.sg</a>.</p>
  </section>
}
