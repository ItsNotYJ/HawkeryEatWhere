# HawkeryEatWhere

HawkeryEatWhere is a mobile web application for discovering Singapore hawker centres and making everyday food outings more rewarding. Users can find places to eat, check scheduled closures, save favourite centres, explore hawker trails, and earn Hawker Points through simulated activities.

Built as an NTU SC2006 student project, the application brings discovery, simulated purchases, and loyalty features into one experience. Users sign in before accessing application features and personal records.

All purchases, payment methods, CDC balances, points, and reward vouchers are simulated. No real money moves, no official CDC value is consumed, and no bank or payment provider is connected. The project is not affiliated with the Singapore Government, however it simulates what is possible through collaborative effort with the government.

## Core features

### Discover places to eat

Search for hawker centres and browse results on a map or in a list. View centre details, narrow results with filters, and explore nearby locations using a device location or a manually selected starting point. Discovery also includes GoWhere listings for hawkers, heartland merchants, and supermarkets, including available budget meal indicators.

### Check closures and plan journeys

View scheduled cleaning and closure information before visiting a centre. Closure details include source information, and requesting directions to a centre with a scheduled closure shows a warning. OneMap supplies journey directions and route estimates. Missing closure information is treated as unknown rather than proof that a centre is open.

### Save favourites

Save centres to a personal favourites list and revisit them from Home or Search. Favourites belong to the signed in account and persist in Firestore.

### Simulate QR purchases and manage a CDC wallet

Scan an application merchant QR code, enter an order amount, select a simulated payment method, and explicitly confirm the purchase. The flow supports simulated CDC allocation, eligible vouchers, digital receipts, and transaction history. Separate customer and authorized merchant flows support simulated CDC and supermarket reward voucher QR redemption.

### Earn Hawker Points and redeem rewards

View account points, point history, membership tier, earned badges, and dining streaks. Browse the reward catalogue, redeem points for simulated reward vouchers, and manage issued vouchers. Trusted backend operations validate redemptions and commit related records together.

### Explore Hawker Trails and challenges

Browse curated trails, start an outing, track completed stops, pause or resume progress, and view trail history. Location check in provides a completion path at every trail stop. Challenges, badges, and dining streaks add goals and simulated rewards. Trail routes and challenge rules are project content rather than official government itineraries.

## Data sources

### Hawker centre locations

[NEA Hawker Centres GeoJSON on data.gov.sg](https://data.gov.sg/datasets/d_4a086da0a5553be1d89383cd90d07ecd/view) supplies centre names, addresses, coordinates, and available descriptive fields. The server adapter validates the source response and retains publisher update metadata.

### Scheduled closures

[Dates of Hawker Centres Closure on data.gov.sg](https://data.gov.sg/datasets/d_bda4baa634dd1cc7a6c7cad5f19e2d68/view) supplies scheduled closure periods. The adapter matches closure records to centres only when the postal code is unique on both sides. These schedules do not establish whether every stall is trading at a particular moment.

### Merchant and supermarket listings

[CDC Vouchers GoWhere](https://www.gowhere.gov.sg/cdcvouchers) supplies public hawker, heartland merchant, and supermarket listings through its merchant and supermarket feeds. Available budget meal indicators come from these feeds. Listings are cached for up to 24 hours per server instance, with source update and retrieval metadata. Public directory inclusion does not connect this application to official CDC payment processing.

### Maps and directions

[OneMap from the Singapore Land Authority](https://www.onemap.gov.sg/) supplies the basemap tiles and routing used by the current implementation. Leaflet renders the maps. Directions send the selected starting point and destination to OneMap through an authenticated backend operation.

### Project catalogues and account records

Reward offers, challenges, simulated merchants, and trail definitions are maintained by the project. Trail research and destination references are documented in the [trail catalogue](src/features/trails/trailCatalogue.md). Firebase Authentication manages user identity, while Cloud Firestore stores personal records such as favourites, progress, points, vouchers, and committed simulated transactions.

## Prototype modes

Public data and simulated account activity have separate configuration switches. `VITE_USE_REAL_CENTRE_DATA=true` selects the public centre and closure endpoint, otherwise discovery uses repository demo records. `VITE_USE_REAL_FUNCTIONS=true` or `1` selects trusted callable operations for purchases and related wallet flows, otherwise those operations use local development stubs that reset on reload. Rewards redemption and trail progress use their trusted callables independently of that switch.

Public data mode does not make payments real. Hosted features require the corresponding Firebase configuration, Functions, rules, and external service access. This README describes repository capabilities, not confirmation that every service is deployed or currently reachable.

## Technology and project guides

The frontend uses React, TypeScript, Vite, Tailwind CSS, and Leaflet. Firebase Authentication, Cloud Firestore, and Cloud Functions provide identity, persistence, and trusted operations. Browser camera access and ZXing support QR scanning.

See the [setup guide](setup.md) for local configuration and checks.

## Team Members

| Name                 | Email                                                   |
| -------------------- | ------------------------------------------------------- |
| Kesler Kok Weng Fong | [KESL0001@e.ntu.edu.sg](mailto:KESL0001@e.ntu.edu.sg)   |
| Ho Yan Jie           | [HOYA0013@e.ntu.edu.sg](mailto:HOYA0013@e.ntu.edu.sg)   |
| Khushi Dhawan        | [KHUSHI009@e.ntu.edu.sg](mailto:KHUSHI009@e.ntu.edu.sg) |
| Gao Zixuan           | [ZGAO012@e.ntu.edu.sg](mailto:ZGAO012@e.ntu.edu.sg)     |
| Xie Yixuan           | [XIEY0042@e.ntu.edu.sg](mailto:XIEY0042@e.ntu.edu.sg)   |
| Zhu Yuean            | [ZHUY0069@e.ntu.edu.sg](mailto:ZHUY0069@e.ntu.edu.sg)   |
