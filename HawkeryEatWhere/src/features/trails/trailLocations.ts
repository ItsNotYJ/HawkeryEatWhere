// Catalogue stop locations verified against public NEA, GoWhere and OneMap records on 28 October 2026.
// These coordinates describe fixed check in destinations, not current opening or closure status.
export type TrailLocation = { name: string, address: string, latitude: number, longitude: number, source: string }

export const TRAIL_LOCATIONS: Record<string, TrailLocation> = {
  "demo_ntu_ccds_n4": {
    "name": "NTU CCDS teaching labs, Block N4",
    "address": "50 Nanyang Avenue, Block N4, Singapore 639798",
    "latitude": 1.346176586042716,
    "longitude": 103.6821610515534,
    "source": "NTU and OneMap"
  },
  "gw_m_merchant_628b379f-0e80-4294-90fa-c56abb1c3ace": {
    "name": "CHONG PANG NASI LEMAK 447 SEMBAWANG",
    "address": "447 Sembawang Road,  S758404;",
    "latitude": 1.42870396664411,
    "longitude": 103.826458207125,
    "source": "GoWhere"
  },
  "gw_m_merchant_c5cc611f-a90d-46eb-8856-5294ac536f82": {
    "name": "HAIG ROAD PUTU PIRING",
    "address": "14 Haig Road, #01-07,  S430014;",
    "latitude": 1.31542509324914,
    "longitude": 103.895479253328,
    "source": "GoWhere"
  },
  "nea_119361": {
    "name": "Jurong East Street 24 Blk 254 (Yuhua Village Market and Food Centre)",
    "address": "Blk 254, Jurong East Street 24, Singapore 600254",
    "latitude": 1.3434881852952274,
    "longitude": 103.73773841154456,
    "source": "NEA"
  },
  "nea_119364": {
    "name": "Marine Parade Central Blk 84 (84 Marine Parade Central Market and Food Centre)",
    "address": "Blk 84, Marine Parade Central, Singapore 440084",
    "latitude": 1.3022965558595991,
    "longitude": 103.90634383419179,
    "source": "NEA"
  },
  "nea_119365": {
    "name": "Kampung Admiralty Hawker Centre",
    "address": "Blk 676, Woodlands Drive 71, Singapore 730676",
    "latitude": 1.4397495181298368,
    "longitude": 103.80072071145584,
    "source": "NEA"
  },
  "nea_119367": {
    "name": "Marsiling Lane Blk 20/21",
    "address": "Blk 20/21, Marsiling Lane, Singapore 730020/730021",
    "latitude": 1.4434162431254685,
    "longitude": 103.7770061037781,
    "source": "NEA"
  },
  "nea_119368": {
    "name": "Marsiling Mall Hawker Centre",
    "address": "Blk 4,Woodlands St 12,Singapore 738623",
    "latitude": 1.4335431810333386,
    "longitude": 103.7798818923625,
    "source": "NEA"
  },
  "nea_119372": {
    "name": "Old Airport Road Blk 51 (51 Old Airport Road Food Centre and Shopping Mall)",
    "address": "Blk 51, Old Airport Road, Singapore 390051",
    "latitude": 1.3082518466799975,
    "longitude": 103.88580870625425,
    "source": "NEA"
  },
  "nea_119379": {
    "name": "Smith Street Blk 335 (Chinatown Complex Market)",
    "address": "Blk 335, Smith Street, Singapore 050335",
    "latitude": 1.2822749608841026,
    "longitude": 103.84323851850745,
    "source": "NEA"
  },
  "nea_119380": {
    "name": "Taman Jurong Market and Food Centre",
    "address": "3, Yung Sheng Road, Singapore 618499",
    "latitude": 1.3347210666007077,
    "longitude": 103.72158379761716,
    "source": "NEA"
  },
  "nea_119381": {
    "name": "Tampines Street 11 Blk 137 (Tampines Round Market and Food Centre)",
    "address": "Blk 137, Tampines Street 11, Singapore 521137",
    "latitude": 1.3453734735523084,
    "longitude": 103.94462942285355,
    "source": "NEA"
  },
  "nea_119389": {
    "name": "Tanjong Pagar Plaza Blk 6 (Blk 6 Tanjong Pagar Plaza Market and Food Centre)",
    "address": "Blk 6, Tanjong Pagar Plaza, Singapore 081006",
    "latitude": 1.276613670144106,
    "longitude": 103.8431616772891,
    "source": "NEA"
  },
  "nea_119401": {
    "name": "Bedok North Street 1 Blk 216",
    "address": "Blk 216, Bedok North Street 1, Singapore 460216",
    "latitude": 1.3270627418405785,
    "longitude": 103.93321797031916,
    "source": "NEA"
  },
  "nea_119404": {
    "name": "Bedok North Street 4 Blk 85 (85 Fengshan Centre)",
    "address": "Blk 85, Bedok North Street 4, Singapore 460085",
    "latitude": 1.3320048242420148,
    "longitude": 103.93876843904202,
    "source": "NEA"
  },
  "nea_119406": {
    "name": "Bedok South Road Blk 16",
    "address": "Blk 16, Bedok South Road, Singapore 460016",
    "latitude": 1.3205008376701182,
    "longitude": 103.93547363751794,
    "source": "NEA"
  },
  "nea_119409": {
    "name": "Boon Lay Place Blk 221A/B (Boon Lay Place Market and Food Village)",
    "address": "Blk 221A/B, Boon Lay Place, Singapore 641221/642221",
    "latitude": 1.3452240653958958,
    "longitude": 103.71280068056076,
    "source": "NEA"
  },
  "nea_119413": {
    "name": "Bukit Merah Lane 1 Blk 120 (Alexandra Village Food Centre)",
    "address": "Blk 120, Bukit Merah Lane, Singapore 150120",
    "latitude": 1.2863059431906378,
    "longitude": 103.8044926373283,
    "source": "NEA"
  },
  "nea_119415": {
    "name": "Bukit Panjang Hawker Centre",
    "address": "2 Bukit Panjang Ring Road, Singapore 679947",
    "latitude": 1.3775974234205033,
    "longitude": 103.7724915268977,
    "source": "NEA"
  },
  "nea_119419": {
    "name": "Ci Yuan Hawker Centre",
    "address": "51 Hougang Avenue 9, Singapore 538776",
    "latitude": 1.3753225375634037,
    "longitude": 103.88293193010286,
    "source": "NEA"
  },
  "nea_119422": {
    "name": "Clementi Ave 3 Blk 448",
    "address": "Blk 448, Clementi Ave 3, Singapore 120448",
    "latitude": 1.3133196935787612,
    "longitude": 103.76451719252249,
    "source": "NEA"
  },
  "nea_119423": {
    "name": "Clementi West Street 2 Blk 726",
    "address": "Blk 726, Clementi West Street 2, Singapore 120726",
    "latitude": 1.303810731977092,
    "longitude": 103.76425074802,
    "source": "NEA"
  },
  "nea_119427": {
    "name": "Geylang Serai Market",
    "address": "1, Geylang Serai, Singapore 402001",
    "latitude": 1.316736349282815,
    "longitude": 103.89822788513564,
    "source": "NEA"
  },
  "nea_119429": {
    "name": "Haig Road Blk 13/14 (Haig Road Market and Cooked Food Centre)",
    "address": "Blk 13/14, Haig Road, Singapore 430013/430014",
    "latitude": 1.3151075206359577,
    "longitude": 103.89558794497685,
    "source": "NEA"
  },
  "nea_119432": {
    "name": "Hawker Centre @ Our Tampines Hub",
    "address": "1 Tampines Walk, Singapore 528523",
    "latitude": 1.3531335979472119,
    "longitude": 103.94040813551574,
    "source": "NEA"
  },
  "nea_119433": {
    "name": "Hougang Street 21 Blk 209 (Kovan Hougang Market and Food Centre)",
    "address": "Blk 209, Hougang Street 21, Singapore 530209",
    "latitude": 1.3590838409319475,
    "longitude": 103.88605536814947,
    "source": "NEA"
  },
  "nea_119435": {
    "name": "Hougang Ave 1 Blk 105 (Hougang 105 Hainanese Village Centre)",
    "address": "Blk 105, Hougang Ave 1, Singapore 530105",
    "latitude": 1.3540827392695727,
    "longitude": 103.89013040811673,
    "source": "NEA"
  },
  "nea_119437": {
    "name": "Jalan Bukit Merah Blk 6 (ABC Brickworks Market/Food Centre)",
    "address": "Blk 6, Jalan Bukit Merah, Singapore 150006",
    "latitude": 1.2868829730421196,
    "longitude": 103.8081312742836,
    "source": "NEA"
  },
  "nea_119439": {
    "name": "Jurong West Hawker Centre",
    "address": "Blk 50, Jurong West St 61, Singapore 648202",
    "latitude": 1.3412641038830853,
    "longitude": 103.69724185257508,
    "source": "NEA"
  },
  "nea_119440": {
    "name": "Jurong East Ave 1 Blk 347 (Yuhua Market and Hawker Centre)",
    "address": "Blk 347, Jurong East Ave 1, Singapore 600347",
    "latitude": 1.3454169827607771,
    "longitude": 103.73170383842115,
    "source": "NEA"
  },
  "nea_119444": {
    "name": "West Coast Drive Blk 503 (Ayer Rajah Food Centre)",
    "address": "Blk 503, West Coast Drive, Singapore 120503",
    "latitude": 1.3118030896284905,
    "longitude": 103.75975140548066,
    "source": "NEA"
  },
  "nea_119445": {
    "name": "Upper Cross Street Blk 531A (Hong Lim Food Centre and Market)",
    "address": "Blk 531A, Upper Cross Street, Singapore 051531",
    "latitude": 1.2852950787883,
    "longitude": 103.84582428335005,
    "source": "NEA"
  },
  "nea_119448": {
    "name": "Yishun Park Hawker Centre",
    "address": "Blk 51, Yishun Avenue 11, Singapore 768867",
    "latitude": 1.4249878627577708,
    "longitude": 103.84474752510276,
    "source": "NEA"
  },
  "nea_119452": {
    "name": "Fernvale Hawker Centre & Market",
    "address": "21 Sengkang West Avenue, FERNVALE COMMUNITY CLUB, Singapore 797650",
    "latitude": 1.3917220930377379,
    "longitude": 103.87703907260794,
    "source": "NEA"
  },
  "nea_119453": {
    "name": "One Punggol Hawker Centre",
    "address": "1 Punggol Drive, ONE PUNGGOL, Singapore 828629",
    "latitude": 1.4087476457286714,
    "longitude": 103.90516945745766,
    "source": "NEA"
  },
  "nea_119454": {
    "name": "Bukit Canberra Hawker Centre",
    "address": "21 Canberra Link, BUKIT CANBERRA, Singapore 756973",
    "latitude": 1.4482633636853246,
    "longitude": 103.8227636322519,
    "source": "NEA"
  },
  "nea_119456": {
    "name": "Senja Hawker Centre",
    "address": "2 Senja Close, SENJA HAWKER CENTRE, Singapore 677632",
    "latitude": 1.387194004486905,
    "longitude": 103.76108397650307,
    "source": "NEA"
  },
  "nea_119458": {
    "name": "Bukit Batok West Hawker Centre",
    "address": "469A Bukit Batok West Avenue 9, HARMONY VILLAGE @ BUKIT BATOK, Singapore 651469",
    "latitude": 1.3554458319148786,
    "longitude": 103.74207854445496,
    "source": "NEA"
  },
  "nea_119460": {
    "name": "Bukit Timah Interim Hawker Centre and Market",
    "address": "2A JALAN SEH CHUAN, Singapore 599213",
    "latitude": 1.3407879159379656,
    "longitude": 103.77521471399332,
    "source": "NEA"
  },
  "nea_119461": {
    "name": "Amoy Street Food Centre (Telok Ayer Food Centre)",
    "address": "National Development Building, Annex B, Telok Ayer Street, Singapore 069111",
    "latitude": 1.2792312094873002,
    "longitude": 103.84661927383159,
    "source": "NEA"
  },
  "nea_119469": {
    "name": "Maxwell Food Centre (Kim Hua Market)",
    "address": "1, Kadayanallur Street, Singapore 069184",
    "latitude": 1.2803314273259558,
    "longitude": 103.844747227493,
    "source": "NEA"
  },
  "nea_119471": {
    "name": "East Coast Lagoon Food Village",
    "address": "1220, East Coast Parkway, Singapore 468960",
    "latitude": 1.3072610657579828,
    "longitude": 103.93479973740149,
    "source": "NEA"
  },
  "nea_119472": {
    "name": "Serangoon Garden Market",
    "address": "49A, Serangoon Garden Way, Singapore 555945",
    "latitude": 1.3630850108080914,
    "longitude": 103.86672494953132,
    "source": "NEA"
  },
  "nea_119478": {
    "name": "Tiong Bahru Market",
    "address": "30, Seng Poh Road, Singapore 168898",
    "latitude": 1.2847855982150984,
    "longitude": 103.83218154655142,
    "source": "NEA"
  },
  "nea_119481": {
    "name": "Dunman Food Centre",
    "address": "271, Onan Road, Singapore 424768",
    "latitude": 1.3094178879625105,
    "longitude": 103.9018254078894,
    "source": "NEA"
  },
  "nea_119489": {
    "name": "Chomp Chomp Food Centre",
    "address": "20, Kensington Park Road, Singapore 557269",
    "latitude": 1.3642325250966993,
    "longitude": 103.86652701707575,
    "source": "NEA"
  }
}
